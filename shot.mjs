#!/usr/bin/env node
/**
 * shot.mjs —— 启动无头浏览器 → 让 bot 连打若干块 → 截图 → 干净退出。
 *
 * 为什么不直接用 `cdp.mjs play --shot`：cdp.mjs 每次执行都是新开一个浏览器实例，
 * 所以「先 eval 跑一局、再 shot」会抓到空局；而 play 路径下截图偶发不落盘。
 * 这个脚本把三步放进同一个会话，并显式等待与关闭。
 *
 * 用法： node shot.mjs [输出文件] [块数] [种子]
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { mkdirSync } from 'node:fs';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, process.argv[2] ?? 'screenshot.png');
const PIECES = Number(process.argv[3] ?? 150);
const SEED = Number(process.argv[4] ?? 1);

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8' };
const server = createServer((req, res) => {
  const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'tetris.html';
  const f = join(HERE, rel);
  if (!existsSync(f)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': MIME[extname(rel)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(readFileSync(f));
});

function findChromium() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  if (existsSync(cache)) {
    for (const d of readdirSync(cache).filter(x => x.startsWith('chromium-')).sort().reverse()) {
      for (const rel of ['chrome-win64\\chrome.exe', 'chrome-win\\chrome.exe', 'chrome-headless-shell-win64\\chrome-headless-shell.exe']) {
        const p = join(cache, d, rel);
        if (existsSync(p)) return p;
      }
    }
  }
  throw new Error('找不到 chromium，请设置 CHROME_PATH');
}

const appPort = await new Promise(r => server.listen(0, '127.0.0.1', () => r(server.address().port)));
const url = `http://127.0.0.1:${appPort}/tetris.html?t=${Date.now()}`;
const profile = join(tmpdir(), 'tetris-shot-' + Date.now());
mkdirSync(profile, { recursive: true });
const dbgPort = 9500 + Math.floor(Math.random() * 400);

const proc = spawn(findChromium(), [
  `--remote-debugging-port=${dbgPort}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--disable-background-networking', '--disable-component-update', '--disable-sync',
  '--disable-gcm-registration', '--no-service-autorun', '--no-pings',
  '--window-size=1100,760', '--headless=new', '--disable-gpu', '--no-sandbox',
  url,
], { stdio: 'ignore', windowsHide: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  let target = null;
  for (let i = 0; i < 120; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${dbgPort}/json/list`)).json();
      target = list.find(t => t.type === 'page' && t.url.includes(`:${appPort}/`));
      if (target?.webSocketDebuggerUrl) break;
    } catch {}
    await sleep(120);
  }
  if (!target) throw new Error('DevTools 端点未就绪');

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', () => rej(new Error('WS 失败'))); });
  let id = 0; const pending = new Map();
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
  });
  const send = (method, params = {}) => new Promise((res, rej) => {
    const i = ++id; pending.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params }));
    setTimeout(() => { if (pending.has(i)) { pending.delete(i); rej(new Error('CDP 超时: ' + method)); } }, 30000);
  });
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };

  // 等页面就绪
  for (let i = 0; i < 100; i++) { if (await evaluate('typeof window.__tetris === "object"')) break; await sleep(150); }

  const run = await evaluate(`(() => { const r = window.__tetris.run(${PIECES}, { seed: ${SEED} }); return JSON.stringify(r); })()`);
  console.log('对局结果:', run);

  // 让渲染帧跑完再截图
  await sleep(600);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
  console.log('已保存:', OUT, `(${Math.round(Buffer.from(shot.data, 'base64').length / 1024)} KB)`);

  ws.close();
} finally {
  try { proc.kill(); } catch {}
  server.close();
}
process.exit(0);

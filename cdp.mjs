#!/usr/bin/env node
/**
 * cdp.mjs —— 零依赖的 Chromium DevTools Protocol 客户端。
 *
 * 为什么不用 playwright/puppeteer：本机 ms-playwright 里只有浏览器二进制（chromium-1208），
 * 没有对应的 JS 包；而 Node 22 自带全局 WebSocket，直接说 CDP 协议就够了。
 *
 * 用法：
 *   node cdp.mjs eval "<js 表达式>"              # 打开页面、求值、打印、退出
 *   node cdp.mjs play --pieces 200               # 让 bot 连打 200 块并打印战绩
 *   node cdp.mjs play --pieces 60 --animate      # 有动画地打（可肉眼观察）
 *   node cdp.mjs shot out.png                    # 截图（headless 下也能出图）
 *
 * 环境变量：
 *   TETRIS_URL   页面 URL，默认 file:// 指向同目录上级的 tetris.html
 *   CHROME_PATH  指定浏览器可执行文件
 */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join, dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = HERE;   // 静态根目录 = cdp.mjs 所在目录（tetris.html 就在旁边）

/* ---------- 起一个极简静态服务器 ----------
   不用 file:// —— 当前工作目录含中文，file:// 在这种路径上不可靠；
   HTTP 也更贴近真实使用方式。 */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json' };
function startServer() {
  const server = createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'tetris.html';
    let file = resolve(ROOT, rel);
    if (!existsSync(file)) {
      // 兜底：无论如何都尝试直接取 ROOT 下的同名文件
      const alt = join(ROOT, rel.split(/[\\/]/).pop());
      if (existsSync(alt)) file = alt;
    }
    if (!existsSync(file)) {
      const msg = `not found: ${rel}\n  ROOT = ${ROOT}\n  tried = ${file}\n  cwd = ${process.cwd()}\n  rootExists = ${existsSync(ROOT)}`;
      console.error('[server 404] ' + msg.replace(/\n\s*/g, ' | '));
      res.writeHead(404); return res.end(msg);
    }
    res.writeHead(200, {
      'content-type': MIME[extname(file)] ?? 'application/octet-stream',
      // 开发期禁用缓存，否则改完文件 Chrome 还在跑旧 JS
      'cache-control': 'no-store, no-cache, must-revalidate',
      'pragma': 'no-cache', 'expires': '0',
    });
    res.end(readFileSync(file));
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, port: server.address().port })));
}

/* ---------- 找浏览器 ---------- */
export function findChromium() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const cache = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright');
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).filter(d => d.startsWith('chromium-')).sort().reverse()) {
      for (const rel of ['chrome-win64\\chrome.exe', 'chrome-win\\chrome.exe', 'chrome-headless-shell-win64\\chrome-headless-shell.exe']) {
        const p = join(cache, dir, rel);
        if (existsSync(p)) return p;
      }
    }
    // 兜底：递归找一次
    const stack = [cache];
    while (stack.length) {
      const d = stack.pop();
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) stack.push(p);
        else if (e.name === 'chrome.exe' || e.name === 'chrome-headless-shell.exe') return p;
      }
    }
  }
  for (const p of [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ]) if (existsSync(p)) return p;
  throw new Error('找不到 chromium，请设置 CHROME_PATH');
}

/* ---------- 极简 CDP 会话 ---------- */
class CDP {
  static async launch({ appPort, url, headless = true } = {}) {
    const exe = findChromium();
    const profile = join(tmpdir(), 'cdp-tetris-' + Date.now());
    mkdirSync(profile, { recursive: true });
    const port = 9200 + Math.floor(Math.random() * 500);
    const args = [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--no-first-run', '--no-default-browser-check', '--disable-extensions',
      // 关键：这台机器走代理，chromium 启动时会卡在 GCM / 组件更新等联网请求上，
      // 导致 DevTools 端点迟迟不就绪。全部关掉，纯离线运行。
      '--disable-background-networking', '--disable-component-update', '--disable-sync',
      '--disable-default-apps', '--disable-gcm-registration', '--disable-client-side-phishing-detection',
      '--no-service-autorun', '--no-pings', '--disable-domain-reliability',
      '--disable-features=Translate,OptimizationHints,MediaRouter',
      '--window-size=1100,760',
      '--allow-file-access-from-files',
      ...(headless ? ['--headless=new', '--disable-gpu', '--no-sandbox'] : []),
      url,
    ];
    const proc = spawn(exe, args, { stdio: 'ignore', windowsHide: true });

    // 等 DevTools 端点起来
    let version = null;
    for (let i = 0; i < 100; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/json/version`);
        if (r.ok) { version = await r.json(); break; }
      } catch { /* 还没起来 */ }
      await new Promise(r => setTimeout(r, 120));
    }
    if (!version) { proc.kill(); throw new Error('DevTools 端点未就绪'); }

    // 找目标页（按端口匹配我们自己的页面，兜底取第一个 page）
    let target = null;
    for (let i = 0; i < 60; i++) {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = list.find(t => t.type === 'page' && t.url.includes(`:${appPort}/`)) ?? list.find(t => t.type === 'page');
      if (target?.webSocketDebuggerUrl) break;
      await new Promise(r => setTimeout(r, 120));
    }
    if (!target) { proc.kill(); throw new Error('找不到页面目标'); }

    const ws = new WebSocket(target.webSocketDebuggerUrl);
    const cdp = new CDP(ws, proc, port);
    await cdp.ready;
    return cdp;
  }

  constructor(ws, proc, port) {
    this.ws = ws; this.proc = proc; this.port = port;
    this.id = 0; this.pending = new Map(); this.console = [];
    this.ready = new Promise((res, rej) => {
      ws.addEventListener('open', () => res());
      ws.addEventListener('error', e => rej(new Error('WebSocket 错误: ' + (e.message ?? 'unknown'))));
    });
    ws.addEventListener('message', ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        this.console.push(msg.params.args.map(a => a.value ?? a.description ?? '').join(' '));
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.console.push('[EXCEPTION] ' + (msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text));
      }
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error(`CDP 超时: ${method}`)); }
      }, 180_000);
    });
  }

  /** 在页面里求值，支持 await */
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', {
      expression, awaitPromise: true, returnByValue: true, allowUnsafeEvalBlockedByCSP: true,
    });
    if (r.exceptionDetails) {
      throw new Error('页面异常: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
    }
    return r.result.value;
  }

  async waitFor(expr, timeoutMs = 15000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      if (await this.eval(expr)) return true;
      await new Promise(r => setTimeout(r, 150));
    }
    throw new Error('等待超时: ' + expr);
  }

  async screenshot(file) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(file, Buffer.from(r.data, 'base64'));
    return file;
  }

  async close() {
    try { this.ws.close(); } catch {}
    try { await fetch(`http://127.0.0.1:${this.port}/json/close/x`); } catch {}
    this.proc.kill();
  }
}

/* ---------- 命令行 ----------
   仅在被当作入口脚本执行时才跑 CLI。否则 shot.mjs 之类的模块 import 本文件时，
   会连带把浏览器启动起来（顶层 await 会立即执行）。 */
export function isMain() {
  const entry = process.argv[1];
  if (!entry) return false;
  const norm = s => resolve(s).replace(/\\/g, '/').toLowerCase();
  return norm(entry) === norm(fileURLToPath(import.meta.url));
}

if (isMain()) {
const argv = process.argv.slice(2);
const cmd = argv[0] ?? 'play';
const flag = (name, def) => {
  const i = argv.indexOf('--' + name);
  return i === -1 ? def : (argv[i + 1]?.startsWith('--') ? true : argv[i + 1]);
};
const has = name => argv.includes('--' + name);

const { server, port: appPort } = await startServer();
const url = process.env.TETRIS_URL || `http://127.0.0.1:${appPort}/tetris.html?t=${Date.now()}`;
const cdp = await CDP.launch({ url, appPort, headless: !has('headed') });

try {
  // 等内核加载；失败不致命 —— eval 命令仍可用来现场诊断
  let booted = true;
  try {
    await cdp.waitFor('typeof window.__tetris === "object"', 20000);
  } catch {
    booted = false;
    console.error('[!] __tetris 未出现，页面可能报错了。诊断信息：');
    try {
      console.error('   ', await cdp.eval('JSON.stringify({href:location.href, ready:document.readyState, title:document.title, hasTetris:typeof window.__tetris, canvases:document.querySelectorAll("canvas").length})'));
    } catch (e2) { console.error('    诊断求值也失败:', e2.message); }
  }
  if (booted) console.error('[i] 内核已就绪');
  if (cdp.console.length) console.error('[console] ' + cdp.console.join('\n[console] '));

  if (cmd === 'eval') {
    const expr = argv.slice(1).filter(a => !a.startsWith('--')).join(' ');
    console.log(JSON.stringify(await cdp.eval(expr), null, 2));
  } else if (cmd === 'play') {
    const pieces = Number(flag('pieces', 200));
    const animate = has('animate');
    if (animate) {
      const res = await cdp.eval(`(async () => {
        window.__tetris.reset(${Number(flag('seed', 20260117))});
        window.__tetris.game.bot = true;
        return 'animating';
      })()`);
      // 有动画：靠页面自己的 rAF 循环推进，直到打完或结束
      const t0 = Date.now();
      while (Date.now() - t0 < 600_000) {
        const s = JSON.parse(await cdp.eval('JSON.stringify(window.__tetris.snapshot())'));
        if (s.pieces >= pieces || s.over) break;
        await new Promise(r => setTimeout(r, 1000));
      }
    } else {
      const res = await cdp.eval(`window.__tetris.run(${pieces}, { seed: ${Number(flag('seed', 20260117))} })`);
      console.error('[i] 连打耗时', res.ms, 'ms');
    }
    const snap = JSON.parse(await cdp.eval('JSON.stringify(window.__tetris.snapshot())'));
    console.log(JSON.stringify(snap, null, 2));
    const shot = flag('shot', null);
    if (shot) { await cdp.screenshot(resolve(HERE, String(shot))); console.error('[i] 截图:', shot); }
  } else if (cmd === 'shot') {
    const file = resolve(HERE, argv[1] ?? 'shot.png');
    await cdp.screenshot(file);
    console.log(file);
  } else if (cmd === 'board') {
    const snap = JSON.parse(await cdp.eval('JSON.stringify(window.__tetris.snapshot())'));
    console.log(snap.board.join('\n'));
    console.log(`piece=${snap.piece} next=${snap.next} score=${snap.score} lines=${snap.lines} pieces=${snap.pieces} over=${snap.over}`);
  } else {
    console.error('未知命令:', cmd);
    process.exitCode = 1;
  }
} catch (e) {
  console.error('[x]', e.message);
  if (cdp.console.length) console.error('[console]', cdp.console.join('\n'));
  process.exitCode = 1;
} finally {
  await cdp.close();
  server.close();
}
}   // end if (isMain())

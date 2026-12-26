#!/usr/bin/env node
/**
 * build-page.mjs —— 把 engine.mjs 内联进 tetris.html，让网页与 Node 共用同一份内核。
 *
 * 为什么要有这一步：
 *   tetris.html 里曾有一份自己手写的内核（位掩码版），与 engine.mjs 是两份实现。
 *   结果是「在 Node 修 bug、网页跑另一份带 bug 的代码」，网页上的 bot 永远不消行，
 *   而 Node 里同一套权重能消上千行 —— 排查成本极高。
 *   现在网页不再自带内核：本脚本把 engine.mjs 注入 HTML 的 <script id="kernel"> 里，
 *   单一来源，改一处两边同时生效。
 *
 * 用法： node build-page.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ENGINE = join(HERE, 'engine.mjs');
const PAGE = join(HERE, 'tetris.html');

const START = '/* ==== KERNEL:START';
const END = '/* ==== KERNEL:END';

/** engine.mjs 是 ESM；内联进经典 <script> 需要去掉 export，并挂到全局 */
function kernelSource() {
  let src = readFileSync(ENGINE, 'utf8');
  src = src.replace(/^#![^\n]*\n/, '');                       // 去掉 shebang
  src = src.replace(/^export (const|function|let|class) /gm, '$1 ');   // 去掉 export 关键字
  if (/^export /m.test(src)) throw new Error('engine.mjs 里还有未处理的 export 语句');
  if (/^\s*import /m.test(src)) throw new Error('engine.mjs 不应有 import（内联要求零依赖）');
  return [
    '/* 本段由 build-page.mjs 从 engine.mjs 自动生成，请勿手工编辑 —— 改 engine.mjs 后重跑构建。 */',
    src.trimEnd(),
    '',
    '/* 暴露给页面脚本（经典 script 作用域，不能靠 ESM export）。',
    '   只挂载 engine.mjs 真正导出的符号，避免引用未导出名导致构建后运行时报错。 */',
    'var KERNEL = { COLS, ROWS, TYPES, ROTATIONS, cellsOf, bottomRow, emptyGrid,',
    '  cloneGrid, fits, drop, place, clearLines, resolveLines, features, placements, makeGame };',
  ].join('\n');
}

const page = readFileSync(PAGE, 'utf8');
const i = page.indexOf(START);
const j = page.indexOf(END);
if (i === -1 || j === -1 || j < i) {
  throw new Error(`tetris.html 里找不到内核占位区块（需要 ${START} ... ${END}）`);
}
const body = kernelSource();
const next = page.slice(0, i + START.length) + ' */\n' + body + '\n' + page.slice(j);
writeFileSync(PAGE, next, 'utf8');

const lines = body.split('\n').length;
console.log(`已内联内核: engine.mjs -> tetris.html  (${lines} 行, ${Buffer.byteLength(body)} 字节)`);
console.log(`tetris.html 现在 ${next.split('\n').length} 行`);

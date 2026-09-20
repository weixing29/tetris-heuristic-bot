#!/usr/bin/env node
/**
 * tune.mjs —— 在 Node 里对启发式权重做搜索（基于 engine.mjs，不再是 tetris.html 的旧内核）。
 *
 * 重要变更：上一版用 vm 从 tetris.html 里抽内核字符串来跑，而 tetris.html 里的内核
 * 与 engine.mjs 是两份不同实现（位掩码 vs grid[row][col]）。结果是「调试新引擎、
 * 调参旧引擎」，所有调参结论对 engine.mjs 无效。现在统一用 engine.mjs 单一来源。
 *
 * 用法：
 *   node tune.mjs baseline            # 看基线权重表现
 *   node tune.mjs search 300          # 随机搜索 300 组权重
 *   node tune.mjs lookahead           # 对比 depth 1 / 2 的收益（比调权重更有效）
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as K from './engine.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const { ROWS, COLS, features, placements, place, clearLines } = K;

/** 评分：经典 Dellacherie 特征 + 可选扩展特征 */
function score(f, lines, w) {
  return w.lines * lines
       + w.agg * f.aggHeight
       + w.holes * f.holes
       + w.bump * f.bumpiness
       + (w.trans ?? 0) * f.rowTransitions;
}

function evalPlacements(grid, type, w) {
  const out = [];
  for (const p of placements(grid, type)) {
    const placed = place(grid, p.matrix, p.row, p.col);
    const nLines = placed.filter(r => r.every(v => v)).length;
    const f = features(clearLines(placed));
    out.push({ ...p, nLines, f, sc: score(f, nLines, w) });
  }
  return out;
}

/** depth=1 纯贪心；depth=2 对下一块做最坏情况（max-min）前瞻 */
function bestMove(grid, type, nextType, w, depth = 2) {
  const cands = evalPlacements(grid, type, w);
  if (!cands.length) return null;
  let best = null;
  for (const c of cands) {
    let v = c.sc;
    if (depth >= 2 && nextType) {
      const after = clearLines(place(grid, c.matrix, c.row, c.col));
      const nxt = evalPlacements(after, nextType, w);
      if (nxt.length) v = Math.min(v, Math.max(...nxt.map(x => x.sc)));
    }
    if (!best || v > best.v) best = { ...c, v };
  }
  return best;
}

/** 跑一局，返回统计 */
function playGame(seed, w, depth = 2, maxPieces = 3000) {
  const g = K.makeGame(seed);
  let pieces = 0, lines = 0, maxH = 0;
  while (!g.over && pieces < maxPieces) {
    const mv = bestMove(g.grid, g.type, g.next, w, depth);
    if (!mv) break;
    lines += g.settle(mv.rot, mv.col).lines;
    pieces++;
    maxH = Math.max(maxH, features(g.grid).maxHeight);
  }
  return { seed, pieces, lines, maxH, lpp: lines / Math.max(1, pieces) };
}

const SEEDS = [1, 7, 42, 777, 31337];

function evaluate(w, depth = 2) {
  const rs = SEEDS.map(s => playGame(s, w, depth));
  const totLines = rs.reduce((a, r) => a + r.lines, 0);
  const totPieces = rs.reduce((a, r) => a + r.pieces, 0);
  return {
    rs, totLines, totPieces,
    lpp: totLines / Math.max(1, totPieces),
    minPieces: Math.min(...rs.map(r => r.pieces)),
  };
}

const BASE = { lines: 0.760666, agg: -0.510066, holes: -0.35663, bump: -0.184483, trans: 0 };

const print = (tag, r) => {
  console.log(`  ${tag}: 块=${r.totPieces} 消行=${r.totLines} 每块=${r.lpp.toFixed(4)} 最短存活=${r.minPieces}`);
  for (const x of r.rs) console.log(`      seed=${String(x.seed).padEnd(6)} 块=${String(x.pieces).padEnd(5)} 消行=${String(x.lines).padEnd(5)} 每块=${x.lpp.toFixed(3)} 最高=${x.maxH}`);
};

const cmd = process.argv[2] ?? 'baseline';

if (cmd === 'baseline') {
  console.log('基线权重（Dellacherie）:');
  print('depth=2', evaluate(BASE, 2));
} else if (cmd === 'lookahead') {
  console.log('前瞻深度对比（同一权重）:');
  print('depth=1（纯贪心）', evaluate(BASE, 1));
  print('depth=2（看下一块）', evaluate(BASE, 2));
} else if (cmd === 'search') {
  const N = Number(process.argv[3] ?? 300);
  const rnd = (a, b) => a + Math.random() * (b - a);
  let best = null;
  for (let i = 0; i < N; i++) {
    const w = {
      lines: rnd(0.4, 1.4),
      agg: -rnd(0.2, 1.0),
      holes: -rnd(0.2, 1.5),
      bump: -rnd(0.02, 0.5),
      trans: -rnd(0, 0.4),
    };
    const r = evaluate(w, 2);
    // 适应度：平均消行为主，最差存活为辅
    const fitness = r.lpp + Math.min(r.minPieces, 2000) / 10000;
    if (!best || fitness > best.fitness) {
      best = { w, fitness, r };
      console.log(`  [${i + 1}/${N}] 新最优 每块=${r.lpp.toFixed(4)} 消行=${r.totLines} 最短存活=${r.minPieces}`);
      console.log('        ' + JSON.stringify(Object.fromEntries(Object.entries(w).map(([k, v]) => [k, +v.toFixed(4)]))));
    }
  }
  if (best) {
    console.log('\n最优权重:');
    console.log(JSON.stringify(best.w, null, 2));
    writeFileSync(join(HERE, 'best-weights.json'), JSON.stringify(best.w, null, 2));
    console.log('已写入 best-weights.json');
  }
} else {
  console.log('用法: node tune.mjs [baseline | lookahead | search N]');
}

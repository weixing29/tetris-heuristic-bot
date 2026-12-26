#!/usr/bin/env node
/**
 * selftest.mjs —— engine.mjs 的断言测试 + 行为测试。
 *
 * 行/列语义：grid[row][col]，row 0 = 最顶行，row ROWS-1 = 最底行。
 *
 * 上一版失败的教训：断言本身写错了（把空盘的 rowTransitions 期望成 0，实际标准
 * 定义就该是 40），真 bug 被假失败淹没。这里每个期望值都手算得出，并且额外加了
 * 「行为测试」——内核光几何正确不够，必须真的会玩。
 *
 * 用法： node selftest.mjs
 */
import * as K from './engine.mjs';
const { COLS, ROWS, TYPES, ROTATIONS, emptyGrid, cellsOf, bottomRow,
        fits, drop, place, clearLines, resolveLines, features, placements, makeGame } = K;

let pass = 0, fail = 0;
const failures = [];
const ok = (name, cond, extra = '') => {
  if (cond) pass++;
  else { fail++; failures.push(`${name}${extra ? '   ' + extra : ''}`); console.log(` FAIL  ${name}${extra ? '   ' + extra : ''}`); }
};
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want),
  `got ${JSON.stringify(got)}  want ${JSON.stringify(want)}`);

const show = g => g.map(r => r.map(v => v ? 'X' : '.').join('')).join('\n');
const count = g => g.reduce((a, r) => a + r.filter(Boolean).length, 0);

/** 用「行号 → 10 字符图」造棋盘，例如 mk({19: 'XXXXXX....'}) */
function mk(spec) {
  const g = emptyGrid();
  for (const key of Object.keys(spec)) {
    const r = Number(key);
    if (!Number.isInteger(r) || r < 0 || r >= ROWS) throw new Error('行号非法: ' + key);
    const s = spec[key];
    for (let c = 0; c < COLS; c++) g[r][c] = s[c] === 'X';
  }
  return g;
}
const one = r => ({ [r]: 'X.........' });
const span = (a, b) => Object.fromEntries([...Array(b - a + 1).keys()].map(i => [a + i, 'X.........']));
const full = r => ({ [r]: 'XXXXXXXXXX' });

/* ============================================================
   1. 形状与旋转
   ============================================================ */
console.log('\n=== 1. 形状与旋转 ===');
eq('方块种类 = 7', TYPES.length, 7);
for (const t of TYPES) {
  const n = ROTATIONS[t].length;
  ok(`${t} 的旋转态数量 1..4`, n >= 1 && n <= 4, `得到 ${n}`);
  ok(`${t} 每个旋转态都恰好 4 格`, ROTATIONS[t].every(m => cellsOf(m).cells.length === 4),
     JSON.stringify(ROTATIONS[t].map(m => cellsOf(m).cells.length)));
}
eq('I 有 4 个旋转态（长条在矩阵内平移，形状相同但偏移不同）', ROTATIONS.I.length, 4);
eq('O 只有 1 个旋转态', ROTATIONS.O.length, 1);
for (const t of TYPES) {
  const s = new Set(ROTATIONS[t].map(m => m.map(r => r.join('')).join('|')));
  eq(`${t} 旋转态已去重`, s.size, ROTATIONS[t].length);
}

/* ============================================================
   2. 列高 heights —— 取最上面那个实心格
   ============================================================ */
console.log('\n=== 2. 列高 ===');
eq('空盘列高全 0', features(emptyGrid()).heights, new Array(COLS).fill(0));
eq('只填底行 -> 1', features(mk(one(19))).heights[0], 1);
eq('row18+row19 -> 2', features(mk({ 18: 'X.........', 19: 'X.........' })).heights[0], 2);
eq('连续 5 格(15..19) -> 5', features(mk(span(15, 19))).heights[0], 5);
eq('整列填满 -> 20', features(mk(span(0, 19))).heights[0], 20);
eq('底行+顶行两段 -> 仍是 20（取最高格）', features(mk({ 0: 'X.........', 19: 'X.........' })).heights[0], 20);
eq('多列独立计算', features(mk({ 19: 'XXXXX.....' })).heights, [1,1,1,1,1,0,0,0,0,0]);
eq('aggHeight = 列高之和', features(mk({ 19: 'XXXXX.....' })).aggHeight, 5);
eq('maxHeight', features(mk(span(15, 19))).maxHeight, 5);

/* ============================================================
   3. 空洞 holes —— 空格且同列下方还有实心格
   ============================================================ */
console.log('\n=== 3. 空洞 ===');
eq('空盘 0 洞', features(emptyGrid()).holes, 0);
eq('只有底行有块 -> 0 洞（不是 19）', features(mk(one(19))).holes, 0);
eq('上方无块的空格不算洞（row18 空、row19 满）', features(mk(one(19))).holes, 0);
eq('被上下夹住的 1 格 = 1 洞', features(mk({ 17: 'X.........', 19: 'X.........' })).holes, 1);
eq('夹住 3 格 = 3 洞', features(mk({ 15: 'X.........', 19: 'X.........' })).holes, 3);
eq('满行 0 洞', features(mk(full(19))).holes, 0);
eq('两列各夹 1 格 = 2 洞', features(mk({ 17: 'XX........', 19: 'XX........' })).holes, 2);

/* ============================================================
   4. 行变换 / 起伏
   ============================================================ */
console.log('\n=== 4. 行变换与起伏 ===');
eq('空盘 = 20 行 x 2 = 40', features(emptyGrid()).rowTransitions, 40);
eq('满一行少 2 次变换', features(mk(full(19))).rowTransitions, 38);
// 手算：'XX..XXXXXX' 内部只有 2 次变换（X->. 与 .->X），两端都接墙
eq("底行 'XX..XXXXXX' 得 2 次变换", features(mk({ 19: 'XX..XXXXXX' })).rowTransitions, 19 * 2 + 2);
eq('空盘起伏 0', features(emptyGrid()).bumpiness, 0);
eq('col0=2 其余 0 -> 起伏 2', features(mk(span(18, 19))).bumpiness, 2);
eq("底行 'XX........' 起伏 1（[1,1,0..] 在 col1/col2 有个 1 的落差）", features(mk({ 19: 'XX........' })).bumpiness, 1);

/* ============================================================
   5. clearLines 不变量
   ============================================================ */
console.log('\n=== 5. 消行 ===');
{
  const g = mk({ 19: 'XXXXXXXXXX', 18: 'X.........' });
  const before = show(g);
  const out = clearLines(g);
  eq('消 1 行后仍是 20 行', out.length, ROWS);
  ok('消 1 行后每行 10 列', out.every(r => r.length === COLS));
  eq('入参未被改动', show(g), before);
  eq('原 row18 的块掉到 row19', out[19][0], true);
  eq('新的 row18 是空的', out[18].every(v => !v), true);
  eq('消 1 行后格数不变（没有凭空丢失方块）', count(out), 1);
}
{
  const g = mk(Object.fromEntries([16,17,18,19].map(r => [r, 'XXXXXXXXXX'])));
  const out = clearLines(g);
  eq('消 4 行后仍是 20 行', out.length, ROWS);
  eq('消 4 行后全空', count(out), 0);
}
eq('没有满行时原样返回（行数不变）', clearLines(emptyGrid()).length, ROWS);
{
  // 满行必须在中间也能被消掉，且上面的行整体下移
  const g = mk({ 19: 'XXXXXXXXXX', 18: 'X.........' });
  const out = clearLines(g);
  eq('跨行下移正确：X 落在最底行最左', out[19][0] === true && out[19][1] === false, true);
}

/* ============================================================
   6. drop / place / fits
   ============================================================ */
console.log('\n=== 6. 落点与放置 ===');
{
  const g = emptyGrid();
  const I = ROTATIONS.I[0];
  const row = drop(g, I, 3);
  ok('空盘 I 横放能落下', row !== null, 'row=' + row);
  eq('落点行 = ROWS-1-bottomRow', row, ROWS - 1 - bottomRow(I));
  const before = show(g);
  const placed = place(g, I, row, 3);
  eq('place 不改入参', show(g), before);
  eq('place 后该行 4 格', placed[19].filter(Boolean).length, 4);
  eq('place 后总格数 4', count(placed), 4);
}
{
  // 堆到 19 行高的柱子，横放 I 应落在柱顶
  const g = mk(span(0, 18));
  const I = ROTATIONS.I[0];
  const row = drop(g, I, 3);
  ok('窄缝里 I 能落在柱顶', row !== null && row >= 0, 'row=' + row);
}
eq('fits 拒绝越界列', fits(emptyGrid(), ROTATIONS.I[0], 0, COLS), false);
eq('fits 拒绝行越底', fits(emptyGrid(), ROTATIONS.I[0], ROWS, 0), false);

/* ============================================================
   7. placements 枚举
   ============================================================ */
console.log('\n=== 7. 落点枚举 ===');
for (const t of TYPES) {
  const ps = placements(emptyGrid(), t);
  ok(`${t} 在空盘有合法落点`, ps.length > 0, 'n=' + ps.length);
  // col 本身可以为负：矩阵带前导空格列时（如 J 的某旋转态 minC=1），
  // col=-1 才能让实心格对齐到第 0 列。合法性要看「实心格」是否落在盘内。
  ok(`${t} 所有实心格都落在盘内`, ps.every(p => cellsOf(p.matrix).cells.every(([dr, dc]) => {
    const c = p.col + dc;
    return c >= 0 && c < COLS;
  })), JSON.stringify(ps.filter(p => !cellsOf(p.matrix).cells.every(([dr, dc]) => p.col + dc >= 0 && p.col + dc < COLS)).slice(0, 2)));
  ok(`${t} 落点行都在盘内`, ps.every(p => p.row >= 0 && p.row < ROWS));
  ok(`${t} 每个落点都真的合法`, ps.every(p => fits(emptyGrid(), p.matrix, p.row, p.col)));
  ok(`${t} 放置后不丢格（总格数 = 4）`, ps.every(p => count(place(emptyGrid(), p.matrix, p.row, p.col)) === 4));
}
// 空盘各形状落点数：横放 7 列 / 竖放 10 列
// I 的 4 个旋转态去重后是 2 横 2 竖 => 7+7+10+10 = 34
eq('空盘 I 落点数 = 7+7+10+10 = 34', placements(emptyGrid(), 'I').length, 34);
eq('空盘 O 落点数 = 9（1 个旋转态 x 9 列）', placements(emptyGrid(), 'O').length, 9);
{
  // 贴底性：所有落点再往下落一格都必须非法
  let allBottom = true;
  for (const t of TYPES) for (const p of placements(emptyGrid(), t))
    if (fits(emptyGrid(), p.matrix, p.row + 1, p.col)) allBottom = false;
  ok('所有落点都贴底（不能再下落）', allBottom);
}

/* ============================================================
   8. 出生 / 出局
   ============================================================ */
console.log('\n=== 8. 出生与出局 ===');
{
  const g = makeGame(42);
  ok('makeGame 立刻出了第一块（type 非空）', g.type != null, 'type=' + g.type);
  ok('第一块有矩阵', Array.isArray(g.matrix) && g.matrix.length > 0);
  ok('第一块能放进空盘', fits(g.grid, g.matrix, g.row, g.col));
  eq('初始 over=false', g.over, false);
  ok('next / third 已就绪', g.next != null && g.third != null);
  eq('7-bag 首三块互不相同', new Set([g.type, g.next, g.third]).size, 3);
}
{
  const types = [];
  const g = makeGame(7);
  for (let i = 0; i < 14; i++) { types.push(g.type); const mv = placements(g.grid, g.type)[0]; g.settle(mv.rot, mv.col); }
  for (let i = 0; i + 6 < types.length; i += 7)
    eq(`7-bag 第 ${i / 7 + 1} 袋含全部 7 种`, new Set(types.slice(i, i + 7)).size, 7);
}
{
  const g = makeGame(1);
  g.grid = mk(Object.fromEntries([...Array(ROWS).keys()].map(r => [r, 'XXXXXXXXXX'])));
  g.spawn();
  eq('顶部无空位时 over=true', g.over, true);
}

/* ============================================================
   9. 行为测试 —— 这套内核到底会不会玩
   ============================================================ */
console.log('\n=== 9. 行为测试：基线权重下的对局表现 ===');
const W = { lines: 0.760666, agg: -0.510066, holes: -0.35663, bump: -0.184483 };

// 用逐行下落作为独立参照，核对高堆、空洞、顶边碰撞及候选顺序。
{
  let seed = 42;
  const random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32;
  for (const type of TYPES) {
    let match = true;
    for (let i = 0; i < 100; i++) {
      const grid = emptyGrid().map((row, r) => row.map(() => r >= i % (ROWS + 1) && random() < 0.45));
      const expected = [];
      ROTATIONS[type].forEach((matrix, rot) => {
        for (let col = 1 - matrix.length; col < COLS; col++) {
          const row = drop(grid, matrix, col);
          if (row !== null) expected.push([rot, col, row]);
        }
      });
      const actual = placements(grid, type).map(p => [p.rot, p.col, p.row]);
      if (JSON.stringify(actual) !== JSON.stringify(expected)) { match = false; break; }
    }
    ok(type + ' 快速落点与逐行下落一致', match);
  }
}

function bestMove(grid, type) {
  let best = null;
  for (const p of placements(grid, type)) {
    const placed = place(grid, p.matrix, p.row, p.col);
    const { after, nLines } = resolveLines(placed);
    const f = features(after);
    const sc = W.lines * nLines + W.agg * f.aggHeight + W.holes * f.holes + W.bump * f.bumpiness;
    if (!best || sc > best.sc) best = { ...p, sc };
  }
  return best;
}

function playGame(seed, maxPieces = 3000) {
  const g = makeGame(seed);
  let pieces = 0, lines = 0, maxH = 0;
  while (!g.over && pieces < maxPieces) {
    const mv = bestMove(g.grid, g.type);
    if (!mv) break;
    lines += g.settle(mv.rot, mv.col).lines;
    pieces++;
    maxH = Math.max(maxH, features(g.grid).maxHeight);
    if (g.grid.length !== ROWS) throw new Error('棋盘行数被破坏: ' + g.grid.length);
  }
  return { seed, pieces, lines, maxH, lpp: +(lines / Math.max(1, pieces)).toFixed(4) };
}

const SEEDS = [1, 7, 42, 777, 31337];
const results = SEEDS.map(s => playGame(s));
console.table(results);
const totLines = results.reduce((a, r) => a + r.lines, 0);
const totPieces = results.reduce((a, r) => a + r.pieces, 0);
const avgLpp = totLines / totPieces;
const minPieces = Math.min(...results.map(r => r.pieces));
console.log(`  合计: 块=${totPieces}  消行=${totLines}  每块平均=${avgLpp.toFixed(4)}  最短存活=${minPieces} 块`);

ok('每块平均消行 > 0.30（会玩的判据）', avgLpp > 0.30, 'lpp=' + avgLpp.toFixed(4));
ok('最短一局活过 300 块（不是出生即死）', minPieces > 300, 'minPieces=' + minPieces);
ok('消行总数 > 500', totLines > 500, 'totLines=' + totLines);
ok('没有任何一局卡在 20 块左右暴毙', results.every(r => r.pieces > 300), JSON.stringify(results.map(r => r.pieces)));

/* ============================================================
   汇总
   ============================================================ */
console.log('\n' + '='.repeat(64));
console.log(`通过 ${pass}   失败 ${fail}`);
if (fail) {
  console.log('\n失败项：');
  for (const f of failures) console.log('  - ' + f);
  process.exitCode = 1;
} else {
  console.log('全部通过 ✅');
}

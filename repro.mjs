// 独立复现：features() 的列高到底怎么算的
import * as K from './engine.mjs';

const mk = (rowsSpec) => {
  const g = K.emptyGrid();
  for (const [r, s] of Object.entries(rowsSpec)) for (let c = 0; c < s.length; c++) g[Number(r)][c] = s[c] === 'X';
  return g;
};

const line = (ch, n = 10) => ch.repeat(n);

console.log('=== 用例 A：第 18、19 行第 0 列都填 ===');
let g = mk({ 18: 'X.........', 19: 'X.........' });
console.log('  格子实测        : g[18][0]=' + g[18][0] + '  g[19][0]=' + g[19][0]);
let f = K.features(g);
console.log('  features.heights: [' + f.heights.join(',') + ']');
console.log('  heights[0]      : ' + f.heights[0] + '   <-- 期望 2');
console.log('  判定            : ' + (f.heights[0] === 2 ? 'PASS' : 'FAIL'));

console.log('\n=== 用例 B：第 15..19 行第 0 列都填（应得高 5）===');
g = mk({ 15:'X.........', 16:'X.........', 17:'X.........', 18:'X.........', 19:'X.........' });
f = K.features(g);
console.log('  heights[0]      : ' + f.heights[0] + '   <-- 期望 5');

console.log('\n=== 用例 C：整列填满（应得高 20）===');
g = mk(Object.fromEntries([...Array(20).keys()].map(r => [r, 'X.........'])));
f = K.features(g);
console.log('  heights[0]      : ' + f.heights[0] + '   <-- 期望 20');

console.log('\n=== 用例 D：空盘 ===');
f = K.features(K.emptyGrid());
console.log('  heights         : [' + f.heights.join(',') + ']   期望全 0');
console.log('  aggHeight       : ' + f.aggHeight);
console.log('  holes           : ' + f.holes);
console.log('  rowTransitions  : ' + f.rowTransitions + '   （空行左右墙=实心，每行 2 次变换 => 20 行共 40，这是标准定义）');

console.log('\n=== 用例 E：真实对局 —— 先看 drop 落点，再看列高 ===');
const game = K.makeGame(12345);
const res = [];
for (let i = 0; i < 12 && !game.over; i++) {
  const ps = K.placements(game.grid, game.type);
  if (!ps.length) { console.log('  第' + i + '块无合法落点'); break; }
  const pick = ps[Math.floor(ps.length / 2)];
  const before = K.features(game.grid);
  const info = game.settle(pick.rot, pick.col);
  const after = K.features(game.grid);
  res.push({ i, type: game.type, row: info.row, col: info.col, lines: info.lines, maxH: after.maxHeight, agg: after.aggHeight, holes: after.holes });
}
console.table(res);
console.log('  消行总数 : ' + game.lines + ' / 已落 ' + game.pieces + ' 块   over=' + game.over);

console.log('\n=== 用例 F：把方块直接放在底部，列高是否反映堆叠 ===');
g = K.emptyGrid();
g[19][0] = true;
console.log('  只填 [19][0]            -> heights[0] = ' + K.features(g).heights[0] + '  期望 1');
g[19][1] = true; g[18][1] = true;
console.log('  再填 [19][1] 和 [18][1] -> heights[1] = ' + K.features(g).heights[1] + '  期望 2');
g[17][1] = true;
console.log('  再填 [17][1]            -> heights[1] = ' + K.features(g).heights[1] + '  期望 3');

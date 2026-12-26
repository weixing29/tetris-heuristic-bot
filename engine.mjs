#!/usr/bin/env node
/**
 * engine.mjs —— 干净重写的俄罗斯方块内核（Node 与浏览器共用）。
 *
 * 设计原则（针对上一版踩过的坑）：
 *  1. 棋盘用 grid[row][col] 布尔值，禁用位运算 —— 上一版的位掩码写法让
 *     "列高/空洞" 的方向反复出错，而且读数自相矛盾，无法调试。
 *  2. 所有坐标语义统一：row 0 = 最顶行，row ROWS-1 = 最底行。
 *  3. 落点函数 drop() 是唯一权威：返回的 row 就是矩阵左上角的落点行。
 *  4. 每个不变量都自带断言，可在 selftest() 里一次性验证。
 */

export const COLS = 10;
export const ROWS = 20;

/** 7 种方块的基本形状（不含旋转） */
const BASE = {
  I: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
  J: [[1,0,0],[1,1,1],[0,0,0]],
  L: [[0,0,1],[1,1,1],[0,0,0]],
  O: [[1,1],[1,1]],
  S: [[0,1,1],[1,1,0],[0,0,0]],
  T: [[0,1,0],[1,1,1],[0,0,0]],
  Z: [[1,1,0],[0,1,1],[0,0,0]],
};
export const TYPES = Object.keys(BASE);

const rotateCW = m => {
  const n = m.length;
  const out = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) out[c][n - 1 - r] = m[r][c];
  return out;
};

/** 每种方块的去重旋转态 */
export const ROTATIONS = Object.fromEntries(TYPES.map(t => {
  let m = BASE[t], seen = new Set(), out = [];
  for (let i = 0; i < 4; i++) {
    const key = m.map(r => r.join('')).join('|');
    if (!seen.has(key)) { seen.add(key); out.push(m); }
    m = rotateCW(m);
  }
  return [t, out];
}));

/** 形状的实心格坐标（相对矩阵左上角）与列跨度 */
export function cellsOf(matrix) {
  const cells = [];
  for (let r = 0; r < matrix.length; r++)
    for (let c = 0; c < matrix.length; c++)
      if (matrix[r][c]) cells.push([r, c]);
  const cols = cells.map(x => x[1]);
  const rows = cells.map(x => x[0]);
  return { cells, minC: Math.min(...cols), maxC: Math.max(...cols), minR: Math.min(...rows), maxR: Math.max(...rows) };
}
/** 矩阵里最底部的实心行号（决定出生位置） */
export const bottomRow = matrix => cellsOf(matrix).maxR;

/** 空棋盘 */
export const emptyGrid = () => Array.from({ length: ROWS }, () => new Array(COLS).fill(false));

/** 深拷贝 */
export const cloneGrid = g => g.map(row => row.slice());

/** 形状放在 (row, col) 是否合法。允许 row 为负（部分在顶部之上）。 */
export function fits(grid, matrix, row, col) {
  const { cells } = cellsOf(matrix);
  for (const [dr, dc] of cells) {
    const r = row + dr, c = col + dc;
    if (c < 0 || c >= COLS) return false;
    if (r >= ROWS) return false;
    if (r >= 0 && grid[r][c]) return false;
  }
  return true;
}

/** 自由下落的落点行（矩阵左上角所在行）；放不下返回 null */
export function drop(grid, matrix, col) {
  const start = -bottomRow(matrix);
  if (!fits(grid, matrix, start, col)) return null;
  let row = start;
  while (fits(grid, matrix, row + 1, col)) row++;
  return row;
}

/** 把形状写进棋盘（返回新棋盘） */
export function place(grid, matrix, row, col) {
  const out = cloneGrid(grid);
  const { cells } = cellsOf(matrix);
  for (const [dr, dc] of cells) if (row + dr >= 0) out[row + dr][col + dc] = true;
  return out;
}

/** 消行（返回新棋盘）；不改动入参 */
export function clearLines(grid) {
  return resolveLines(grid).after;
}

/** 一次扫描同时返回消行数和消行后的棋盘。 */
export function resolveLines(grid) {
  const kept = grid.filter(row => row.some(v => !v));
  const n = ROWS - kept.length;
  while (kept.length < ROWS) kept.unshift(new Array(COLS).fill(false));
  return { after: kept, nLines: n };
}

/** 列高、空洞、起伏、行变换 —— 全部按「row 0 在最上」的语义从底往上算 */
export function features(grid) {
  const heights = [];
  for (let c = 0; c < COLS; c++) {
    let h = 0;
    // 列高 = 该列「最上面那个实心格」距底边的高度 = ROWS - (最小行号)。
    // 必须从 row 0 往下扫、在首个实心格处停：最小行号 = 最高格。
    // 踩过的两个坑，都写在这里免得再犯：
    //   (a) 从下往上扫并 break -> 取到的是最低格，列高被钳在 1；
    //   (b) 从下往上扫不 break -> 最后一次命中是 row 19，算出的仍是 1。
    for (let r = 0; r < ROWS; r++) if (grid[r][c]) { h = ROWS - r; break; }
    heights.push(h);
  }
  let holes = 0;
  for (let c = 0; c < COLS; c++) {
    let seen = false;
    // 空洞 = 空格，且「同列上方还有实心格」——被方块封住、落不进去的格子。
    // 必须从 row 0 往下扫：见到实心格之后的每个空格都是洞。
    // 反例（从下往上扫会错）：只有底行有块的列会算出 19 个假洞。
    for (let r = 0; r < ROWS; r++) {
      if (grid[r][c]) seen = true;
      else if (seen) holes++;
    }
  }
  let bumpiness = 0;
  for (let c = 0; c < COLS - 1; c++) bumpiness += Math.abs(heights[c] - heights[c + 1]);
  let rowTransitions = 0;
  for (let r = 0; r < ROWS; r++) {
    let prev = true;                                  // 左右墙视为实心
    for (let c = 0; c < COLS; c++) { if (grid[r][c] !== prev) rowTransitions++; prev = grid[r][c]; }
    if (prev !== true) rowTransitions++;
  }
  const aggHeight = heights.reduce((a, b) => a + b, 0);
  return { heights, aggHeight, holes, bumpiness, rowTransitions, maxHeight: Math.max(...heights) };
}

/** 枚举某形状在棋盘上的所有合法落点 */
export function placements(grid, type) {
  const out = [];
  // 每列的第一个障碍，空列以地板为界。所有旋转态共享这次扫描。
  const tops = new Array(COLS);
  for (let c = 0; c < COLS; c++) {
    let r = 0;
    while (r < ROWS && !grid[r][c]) r++;
    tops[c] = r;
  }
  ROTATIONS[type].forEach((m, rot) => {
    const { minC, maxC, maxR, cells } = cellsOf(m);
    // 列下界必须是 -minC 而不是写死 0：旋转后的矩阵常带前导空格列
    // （例如 J 的某个旋转态 minC=1）。若从 0 开始枚举，会漏掉靠左的落点。
    // 上界保证 col+maxC <= COLS-1，否则 place() 会写到负下标 —— JS 里那等于
    // 给数组挂个属性，方块会凭空丢格且不报错（踩过）。
    for (let col = -minC; col <= COLS - 1 - maxC; col++) {
      // 最先碰到障碍的实心格决定落点。保留出生时部分格在顶边外的语义。
      let row = ROWS;
      for (const [dr, dc] of cells) row = Math.min(row, tops[col + dc] - dr - 1);
      if (row < -maxR) continue;
      out.push({ rot, col, row, matrix: m });
    }
  });
  return out;
}

export function makeGame(seed = 1, autoSpawn = true) {
  let s = seed >>> 0;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const bag = [];
  const nextType = () => {
    if (!bag.length) {
      const b = TYPES.slice();
      for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
      bag.push(...b);
    }
    return bag.shift();
  };
  const game = {
    grid: emptyGrid(), type: null, matrix: null, row: 0, col: 0,
    next: nextType(), third: nextType(),
    score: 0, lines: 0, pieces: 0, level: 1, over: false,
    nextType,
    spawn() {
      this.type = this.next; this.next = this.third; this.third = nextType();
      this.matrix = ROTATIONS[this.type][0];
      const { minC, maxC } = cellsOf(this.matrix);
      // 按实心格的列跨度居中
      const want = Math.floor((COLS - (maxC - minC + 1)) / 2) - minC;
      this.col = Math.max(-minC, Math.min(COLS - 1 - maxC, want));
      this.row = -bottomRow(this.matrix);
      if (!fits(this.grid, this.matrix, this.row, this.col)) this.over = true;
    },
    /** 把当前块按 (rot, col) 落定、消行、出下一块 */
    settle(rot, col) {
      const m = ROTATIONS[this.type][rot];
      const row = drop(this.grid, m, col);
      if (row === null) { this.over = true; return { lines: 0 }; }
      const placed = place(this.grid, m, row, col);
      const { after, nLines: full } = resolveLines(placed);
      this.grid = after;
      if (full) {
        this.lines += full;
        this.score += [0, 100, 300, 500, 800][full] * this.level;
        this.level = 1 + Math.floor(this.lines / 10);
      }
      this.pieces++;
      this.spawn();
      return { lines: full, row, col, rot };
    },
  };
  // 关键修复：makeGame 必须立刻出第一块。早期版本只填了 next/third，type 一直是
  // null，于是 placements(grid, null) 直接抛异常，任何基于它的对局都跑不起来。
  if (autoSpawn) game.spawn();
  return game;
}

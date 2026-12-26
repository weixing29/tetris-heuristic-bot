# Block Rush · 方块街机

[下载 Windows 单文件版](https://github.com/weixing29/tetris-heuristic-bot/releases/latest/download/BlockRush.exe) · [版本记录](CHANGELOG.md) · [Code signing policy](CODE_SIGNING.md) · [桌面版构建说明](native/README.md)

![Windows 桌面版](native/desktop.png)

双击运行，按 Enter 开始，B 切换 AI，P 暂停，R 重开。方向键移动和旋转，空格硬降。原生 C / Win32 桌面版可离线运行，已在 Windows 11 x64 上测试。

发布版使用项目自签名证书，Windows 默认不信任该证书。请从 GitHub Releases 下载并对照同版本 SHA256SUMS.txt 核验文件。无需安装证书。

## 这个项目是什么

一个俄罗斯方块自动对局实验台。核心不是"能玩"，而是**怎么证明它真的会玩**：

- **JavaScript 共享内核**：`engine.mjs` 是唯一的棋盘/形状/落点/特征实现，Node 与网页共用。
  网页没有自己那份内核 —— 由 `build-page.mjs` 在构建时把内核内联进 HTML。
- **可验证**：`selftest.mjs` 提供 122 项断言（几何、不变量、消行）+ **行为判据**（每块消行 > 0.30）。
- **可复核**：`cdp.mjs` 用 Node 内置 WebSocket 直接说 CDP 协议，在无头 Chromium 里实跑网页 bot 并读回战绩。

## 实测表现

基线权重（Dellacherie / El-Tetris 组合），纯一步贪心，6 个种子：

| 种子 | 块数 | 消行 | 每块消行 |
|---|---|---|---|
| 1 | 3000¹ | 1198 | 0.399 |
| 42 | 3000¹ | 1190 | 0.397 |
| 777 | 3000¹ | 1198 | 0.399 |
| 31337 | 1972 | 774 | 0.393 |
| 20260117 | 1953 | 765 | 0.392 |
| 7 | 634 | 240 | 0.379 |

¹ 达到 3000 块的测试上限时仍未结束。合计 **每块平均消行 0.397**。

以上数据使用网页端按键模拟。原生版用相同的移动规则进行回归测试。Node 自测直接放置方块，在高堆叠时结果可能不同。

## 快速开始

```bash
git clone https://github.com/weixing29/tetris-heuristic-bot.git
cd tetris-heuristic-bot

node selftest.mjs                          # 122 项断言 + 行为测试
node cdp.mjs play --pieces 200             # 无头浏览器里跑网页 bot 并打印战绩
node cdp.mjs play --pieces 120 --animate   # 有动画（可肉眼观察）
node shot.mjs screenshot.png 1200 1        # 连打 1200 块并出一张截图
node tune.mjs lookahead                    # 对比 贪心 vs 前瞻
node tune.mjs search 300                   # 随机搜索权重（较慢）
node build-page.mjs                        # 改了 engine.mjs 后必须重跑
```

直接双击 `tetris.html` 也能玩（内核已内联，不需要起服务器）。

操作：`← →` 移动 · `↑` 旋转 · `↓` 软降 · `Space` 硬降 · `P` 暂停 · `R` 重开 · 点 `BOT` 让 AI 接管。

## 文件结构

```
engine.mjs        JavaScript 内核：grid[row][col] 布尔棋盘、7-bag 随机、落点枚举、评分特征
tetris.html       页面：渲染 + 输入 + BOT（内核区由构建脚本生成）
build-page.mjs    把 engine.mjs 内联进 tetris.html，保证只有一份实现
selftest.mjs      122 项断言 + 行为判据
cdp.mjs           零依赖 CDP 客户端：无头浏览器实跑 / 截图 / 求值
shot.mjs          一条命令出图：启动 → 连打 → 截图 → 退出（同一会话内完成）
tune.mjs          权重搜索（基于 engine.mjs）
repro.mjs         最小复现：列高 bug 的直接证据
```

## 设计取舍

**为什么用 `grid[row][col]` 布尔值，而不是位掩码？**

上一版用位掩码（每行一个整数 + 位移取位）。列高、空洞、起伏这几个特征需要反复做"从某方向扫描"的操作，位运算把"行号↔位序"的映射混进来之后，方向错误极难发现，而且出现过**读数自相矛盾**、无法调试的情况。布尔网格牺牲一点性能，换来可直接打印、可直接肉眼核对的棋盘。

**为什么只做一步贪心，不做前瞻？**

因为实测下来，那个前瞻是**有害**的（见下文"坑 2"）。要做前瞻，前后两步必须用同一把尺子衡量；在没做到这点之前，贪心更可靠且已验证。

## 踩过的三个坑

这三个 bug 是同一类：**几何算错了，但表现得像是"AI 不会玩"**。记录下来，因为它们非常容易重犯。

### 坑 1：列高取到了最低那个格，导致列高恒为 1

```js
// 错：从下往上扫，遇到第一个填充格就 break —— 取到的是最低格
for (let r = ROWS - 1; r >= 0; r--) if (grid[r][c]) { h = ROWS - r; break; }

// 对：从上往下扫，首个命中的就是最高格
for (let r = 0; r < ROWS; r++) if (grid[r][c]) { h = ROWS - r; break; }
```

列高的定义是"该列**最上面**那个格距底边的高度"。取到最低格时，除非整列填满，列高永远是 1，于是 `aggHeight`、`bumpiness`、`holes` 全部失去区分度 → 所有落点评分几乎相同 → bot 只能往同一根柱子上叠到顶。

`repro.mjs` 就是这个 bug 的最小复现：连续 5 格的列和整列填满，都返回 1。

### 坑 2：前瞻两步用了不同的量纲

```js
// 错：拿两个尺度的数取 min
value = Math.min(p.score, oneStep(p.after, nextType));
```

`p.score` 是"当前落子"的分（约 -2.2），而 `oneStep()` 返回的是"下一块在**未来棋盘**上的最优分"（约 -4.1 —— 未来棋盘更高，`aggHeight` 更大，分自然更低）。**量纲不同的两个数不能比大小**，取 min 的结果是用噪声覆盖了真实评分，排序退化成近似随机。

实测（同权重）：`depth=1` 每块消行 0.397（3000 块不死），坏前瞻 0.000（40 块即死）。

### 坑 3：动作生成器写反方向，且规划期就污染了状态

```js
// 错：推 'right' 却减列，推 'left' 却加列；而且规划阶段就改了 g.col
while (g.col < target.col) { acts.push('right'); g.col++; }
while (g.col > target.col) { acts.push('left');  g.col--; }
```

后果最隐蔽：**每一块规划完 `g.col` 都被改成 3**，落点与计划彻底脱节 —— 计划落在第 0 列，实际落在第 3 列。表现是"bot 在堆叠"，但根因是一个方向写反的循环。

修法：动作生成必须是**纯函数**，只读状态不写状态。

## 方法论

这个项目最值得留下的不是代码，是三条判据：

1. **几何正确 ≠ 会玩。** 必须加行为判据（每块消行 > 0.30），否则几何全对也可能 0 消行。
2. **断言写错会淹没真 bug。** 曾经把"空盘 `rowTransitions`"期望成 0（标准定义其实是 40），一堆假失败把真 bug 盖住了。每个期望值都要能手算出来。
3. **控制变量。** 怀疑评分函数？把页面内核和 Node 内核喂同一块棋盘，逐字段对比输出。怀疑前瞻？只改前瞻跑同一批种子。**不要靠读代码推理，要靠对拍。**

## License

MIT

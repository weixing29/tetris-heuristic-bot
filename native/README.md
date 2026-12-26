# Block Rush · Windows 桌面版

双击 BlockRush.exe 即可离线运行。程序使用 C、Win32 和 GDI，背景、图标均嵌入 EXE。运行时无需安装编译工具。

## 操作

按 Enter 开始或继续，按左右方向键移动、上键旋转、下键软降、空格硬降。B 开关 AI，P 暂停，R 立即重开。切出窗口会自动暂停。鼠标可操作窗口内的按钮。

## 兼容性

目标为 Windows 7 至 11 中支持 x86 桌面程序的系统。已实测 Windows 11 x64。没有在旧系统、ARM 或禁用 32 位兼容层的系统上验证。本地构建默认不签名。GitHub 发布版使用项目自签名证书，Windows 默认不信任该证书。

## 构建与回归测试

使用 Windows PowerShell 和 Zig 0.13.0 完整发行包，在 native 目录运行以下命令，将路径替换为本地 Zig 路径。

    .\build.ps1 -Zig C:\tools\zig\zig.exe

程序生成在 build\BlockRush.exe。构建脚本还会运行 test.c，对比五组固定种子的落块数、消行数和分数。测试程序只供开发使用。sky.bgra 为 550 × 360 的自上而下 BGRA 背景，来自项目原有的像素场景和标题。

桌面版和 JavaScript 版分别维护。修改评分或规则后，请用相同种子分别运行并核对结果。

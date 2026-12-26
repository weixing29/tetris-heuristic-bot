# 更新日志

## v1.0.0 · 2026-12-26

- 首次发布 Windows x86 单文件桌面版，支持手动操作、AI 对局、窗口缩放和失焦暂停。
- 重做像素街机界面，保留网页版和移动端触控。
- 优化 JavaScript 落点搜索与消行处理，增加随机棋盘对照测试。
- 桌面版通过五组固定种子回归测试，JavaScript 版通过 122 项测试。

### 下载与校验

下载 BlockRush.exe 即可运行。已在 Windows 11 x64 实测，较早 Windows 版本尚未实测。程序使用自签名证书，Windows 默认不信任此发布者。无需导入证书。

在 PowerShell 中运行 `Get-FileHash .\BlockRush.exe -Algorithm SHA256`，与同版本 SHA256SUMS.txt 比较。

签名证书 SHA-256 指纹为 `3EB48BB1520093BAA6346CF45E25337C0BCC346037454BD787DC8AF4C072850B`。

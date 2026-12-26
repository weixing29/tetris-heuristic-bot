# 版本与发布

使用语义化版本。修复增加补丁号，兼容的新功能增加次版本号，不兼容变更增加主版本号。已发布的标签和附件不覆盖，修正时发布新版本。

1. 修改根目录 VERSION，格式为 X.Y.Z。在 CHANGELOG.md 顶部补充变更、兼容范围和验证结果。
2. 在仓库根目录运行 node selftest.mjs 和 .\native\build.ps1。构建脚本从 VERSION 生成窗口标题、清单和 EXE 版本资源，并检查文件版本、产品版本和五组基准对局。
3. 在本地用项目代码签名证书对 native/build/BlockRush.exe 做 SHA-256 Authenticode 签名。私钥仅存于本机证书库。证书轮换时在更新日志记录新指纹。自签名不能证明发布者的真实身份。
4. 核验签名内容及文件摘要，实测启动、AI、暂停和关闭。签名后再生成 SHA256SUMS.txt。
5. 在通过测试的 main 提交上建立与 VERSION 对应的 vX.Y.Z 附注标签。推送后使用 gh release create --verify-tag 发布 EXE 与校验文件。下载附件，核对哈希和标签指向。

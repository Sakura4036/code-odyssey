# T62 · 验证三平台安装与文件行为

**功能** 2026-12-30-code-odyssey · **任务** T62 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/06-examples/02-task-compat.md`

[S6 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §2、§4、§8 · A01、A02、A06、A11、A12

**前置任务**　[T53](../05-summit/03-task-poster.md)、[T54](../05-summit/04-task-summary.md)

**预计改动**　`.github/workflows/`、`tests/integration/cli.*`、`tests/browser/offline.*`、`tests/browser/cards.*`、`package.json`

## 交付

安排 macOS、Linux、Windows 与 Node 22、24 的定向验证。覆盖路径、子进程、取消、重名、缓存、失败恢复、输出打开和离线资源。CI 使用隔离的替身，真实登录检查单列。不得将用户私有缓存作为测试材料。

## 完成条件

从干净源码副本按 T11 实测入口安装，检查实际退出码、文件内容和报告路径。列出各系统、版本、观察到的结果和未执行组合。每个系统至少一次从本地离线报告下载中文卡片，含缺少常用中文系统字体的 Linux 环境。核验内嵌字体加载、实际 PNG 的文本、尺寸与溢出，不能只看文件头。仅写好 CI 配置不算矩阵通过。

# T41 · 从 CLI 打开第一份离线报告

**功能** 2026-12-30-code-odyssey · **任务** T41 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/04-journey/01-task-offline.md`

[S4 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §2.2、§4、§5 · A08、A12

**前置任务**　[T34](../03-stories/04-task-calibrate.md)

**预计改动**　`src/report/bundle.ts`、`src/output/`、`src/web/{entry,navigation}.ts`、`tests/browser/offline.*`

## 交付

生成单文件 HTML，内嵌所需样式、脚本、数据和素材。复用 T26 的落盘模块和 T34 的三类样本。内嵌 JSON 做脚本上下文转义，用户内容用文本节点渲染。原提交地址只允许来自已验证平台主机的 HTTPS 链接。默认只生成 HTML 并打开，支持指定位置、可选 JSON 与 --no-open。先以无数字封面和一个有数据节点跑通动态目录。

## 完成条件

从带空格目录以 `file://` 断网打开。注入含脚本结束符的标题并监测请求，无执行与自动外连。验证重名后缀、无法打开仍提示路径，零记录不生成伪报告。离线禁用 Worker 后仍可读，长中文和缺失维度不能导致整页报错。实测标题含脚本结束符、非法跳转和同名文件同时存在。

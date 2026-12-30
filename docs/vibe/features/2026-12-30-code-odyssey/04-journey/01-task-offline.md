# T41 · 从 CLI 打开第一份离线报告

**功能** 2026-12-30-code-odyssey · **任务** T41 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/04-journey/01-task-offline.md`

[S4 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §2.2、§4、§5 · A08、A12

**前置任务**　[T34](../03-stories/04-task-calibrate.md)

**预计改动**　`src/report/bundle.ts`、`src/output/`、`src/web/{entry,navigation}.ts`、`tests/browser/offline.*`

## 交付

生成单文件 HTML，内嵌所需样式、脚本、数据和素材。安全序列化标题、仓库名与昵称，校验外链。默认只生成 HTML 并打开，支持指定位置、可选 JSON 与 --no-open。先以无数字封面和一个有数据节点跑通动态目录。

## 完成条件

从带空格目录以 `file://` 断网打开。注入含脚本结束符的标题并监测请求，无执行与自动外连。验证重名后缀、无法打开仍提示路径，零记录不生成伪报告。

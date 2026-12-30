# T26 · 通过 CLI 导出可核对的统计

**功能** 2026-12-30-code-odyssey · **任务** T26 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/02-collection/06-task-export.md`

[S2 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §2、§4、§7 · A04、A06、A12

**前置任务**　[T25](../02-collection/05-task-facts.md)

**预计改动**　`src/cli/run.ts`、`src/report/model.ts`、`src/output/files.ts`、`tests/integration/export.*`

## 交付

串联选择、采集、恢复、统计，接入 --export-json 及 --output。先提供可演示的统计输出，后续与 HTML 共用同一报告模型。保护已有文件，处理路径空格、不可写目录与同名竞争。

## 完成条件

用固定平台回放执行 `npm start -- --year 2026 --platform github,gitee --export-json --no-open`，重跑两次。读取磁盘内容核对 A04，旧文件不变。不输出密钥、缓存明细或失败清单。

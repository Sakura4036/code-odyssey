# T22 · 统计发起与参与的 PR

**功能** 2026-12-30-code-odyssey · **任务** T22 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/02-collection/02-task-collaboration.md`

[S2 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §3.1–3.2 · A05

**前置任务**　[T13](../01-cli/03-task-scope.md)

**预计改动**　`src/providers/*/pulls.ts`、`src/collect/collaboration.ts`、`tests/collect/collaboration.*`

## 交付

按创建时间与采集时状态统计本人 PR，按本人事件时间汇总他人的 PR。为两平台分别核对审查和行评论的真实事件类型，排除指派、普通讨论和自动检查。以事件 ID 去重，独立于提交入口。

## 完成条件

回放上年发起今年合并、上年创建今年审查、同一 PR 两次审查三条行评、同编号不同平台及纯协作。分别断言归属年、1 个参与 PR 和 3 条行评。

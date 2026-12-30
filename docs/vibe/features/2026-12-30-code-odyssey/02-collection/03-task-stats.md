# T23 · 获取增删并支持中断恢复

**功能** 2026-12-30-code-odyssey · **任务** T23 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/02-collection/03-task-stats.md`

[S2 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §3.2、§4 · A03、A06、A12

**前置任务**　[T21](../02-collection/01-task-commits.md)

**预计改动**　`src/providers/*/stats.ts`、`src/collect/queue.ts`、`src/cache/details.ts`、`tests/collect/resume.*`

## 交付

GitHub 批量查增删，Gitee 按 SHA 拉取。按账号、平台和仓库隔离 JSON，区分完整、缺失、失败。限制缓存访问，安全替换文件，处理并发写入。进度和剩余时间随请求反馈更新。只缓存标量统计与必要元数据。

## 完成条件

在临时缓存目录中断、并行重跑、刷新和清理。对照请求日志，成功 SHA 不重取，失败项可补，刷新后不沿用过期详情。检查清理未触及报告或凭据，缓存无 diff、正文、完整响应。

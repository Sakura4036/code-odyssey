# T23 · 获取增删并支持中断恢复

**功能** 2026-12-30-code-odyssey · **任务** T23 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/02-collection/03-task-stats.md`

[S2 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §3.2、§4 · A03、A06、A12

**前置任务**　[T21](../02-collection/01-task-commits.md)

**预计改动**　`src/providers/*/stats.ts`、`src/collect/queue.ts`、`src/cache/details.ts`、`src/cli/`、`tests/collect/resume.*`

## 交付

GitHub 批量查增删，Gitee 按 SHA 拉取。依 §4 在用户私有目录按账号、平台和稳定仓库 ID 隔离 JSON，区分完整、缺失、失败。限制缓存访问，安全替换文件，处理并发写入。进度和剩余时间随请求反馈更新。只缓存成功取得的整对增删和必要元数据。GraphQL 批次部分出错时按 SHA 单独判断并仅补失败项。响应过大时尝试缩小批次，单项仍超限时进入失败汇总。接通 T11 的独立清理入口，清理只触及本工具详情目录，不跟随链接，不改动选择记录。

## 完成条件

在临时缓存目录中断、并行重跑、刷新和清理。对照请求日志，成功 SHA 不重取，失败项可补，刷新后不沿用过期详情。回放同批成功与失败、2 MiB 附带文件内容、超限单项。已知零值有效，未知不写成零。经 T13 保存排除项，执行 `npm start -- --clear-cache`，确认不调用平台且直接退出。普通重跑后原排除项仍生效，报告与凭据不受影响，缓存无 diff、正文或完整响应。

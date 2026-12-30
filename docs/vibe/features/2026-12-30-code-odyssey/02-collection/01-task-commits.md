# T21 · 还原本人默认分支提交

**功能** 2026-12-30-code-odyssey · **任务** T21 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/02-collection/01-task-commits.md`

[S2 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §3.1、§7 · A03、A04

**前置任务**　[T13](../01-cli/03-task-scope.md)

**预计改动**　`src/providers/*/commits.ts`、`src/collect/commits.ts`、`tests/collect/commits.*`

## 交付

读取当前默认分支并分页。GitHub 可缩小候选后再核对账号 ID，Gitee 必须无作者过滤地列出后本地核对。保留根提交，排除多父和未关联作者。作者时间按报告时区归年，避免以一条旧记录提前终止。只留首行和必要元数据。

## 完成条件

回放两页重叠、乱序作者时间及服务端作者过滤漏查。检查 Gitee 实际请求不含作者过滤。换默认分支后，不再可达的旧 SHA 消失。

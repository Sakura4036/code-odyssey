# T24 · 处理限流与逐仓失败

**功能** 2026-12-30-code-odyssey · **任务** T24 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/02-collection/04-task-recovery.md`

[S2 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §4 · A05、A06

**前置任务**　[T22](../02-collection/02-task-collaboration.md)、[T23](../02-collection/03-task-stats.md)

**预计改动**　`src/collect/run.ts`、`src/cli/recovery.ts`、`tests/collect/failures.*`

## 交付

将提交与协作结果按仓库合并，短暂错误有限重试，限流降低速率。孤立错误继续，身份失效停止相应平台。汇总后重试、保留或跳过，生成唯一保留集合。全空时回到范围指引。

## 完成条件

注入超时、限流、账号失效、空仓和跨仓部分失败。核对请求顺序及终止条件。可保留部分成功，完全失败无伪成功选项，纯协作仍可继续。

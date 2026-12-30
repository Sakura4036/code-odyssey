# T25 · 核对年度数字和镜像分组

**功能** 2026-12-30-code-odyssey · **任务** T25 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/02-collection/05-task-facts.md`

[S2 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §3.2–3.3、§9 · A04、A05、A06

**前置任务**　[T24](../02-collection/04-task-recovery.md)

**决策条件**　D1、D2 仅阻塞镜像提示边界与语言冲突处理，详见[总览](../00-index.md)。

**预计改动**　`src/analysis/facts.ts`、`src/analysis/mirrors.ts`、`src/cli/mirrors.ts`、`tests/analysis/facts.*`

## 交付

分别建立全局 SHA 集合和仓库、平台来源。镜像仅在确认后合并展示。计算连续日、月份、时钟、净增、主语言频次与协作。缺失不补零。先做可明确归属的样本，镜像提示边界和冲突语言归属须按总览 D1、D2 解决。

## 完成条件

复算 §3.3 并测试闰日、跨年、负净增、镜像接受和拒绝、跳过其中一方。1,000 条仅 950 条有详情时保留全部提交，仅累加已知行数。不同主语言冲突样本按 D2 的最终决定补验。

# T33 · 计算人格、六维及解锁资格

**功能** 2026-12-30-code-odyssey · **任务** T33 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/03-stories/03-task-persona.md`

[S3 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §6.2、§6.4 · A07、A10

**前置任务**　[T31](../03-stories/01-task-content.md)

**预计改动**　`src/analysis/personality.ts`、`src/analysis/awards.ts`、`content/personas/`、`content/awards/`、`tests/analysis/rewards.*`

## 交付

对照规则表实现 0–100 人格评分、证据门槛、确定性并列选择、少量记录和纯协作适配。独立计算六维、全部隐藏资格、固定阈值与事件成就。将数据资格与浏览器探索进度分开，不生成相对排名奖。

## 完成条件

对比一次凌晨和数十个夜晚，运行阈值前后、零删除与未知、无隐藏与多隐藏、仅审查。记录打分与依据，重复事件只计一次，不强制凑特征数。

# T34 · 校准内容并交付稳定报告模型

**功能** 2026-12-30-code-odyssey · **任务** T34 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/03-stories/04-task-calibrate.md`

[S3 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §6.1–6.5、§7–8 · A07、A10

**前置任务**　[T32](../03-stories/02-task-anecdotes.md)、[T33](../03-stories/03-task-persona.md)

**预计改动**　`src/report/model.ts`、`src/analysis/select.ts`、`content/`、`tests/fixtures/profiles/`、`docs/rules.md`、`tests/fixtures/report/`

## 交付

接入人格关联的趣事选择、代表成就、称号对应的卡片品质及规则版本。按人格校准行为门槛，记录证据，不沿用讨论中的示意值。以夜间、多仓、协作、稀疏、超高活跃样本检查误判、过度集中与重复，获准真实样本只留聚合结论。先复核阈值再调整，不追求固定命中比例。

## 完成条件

多次运行相同输入，比较有序故事、雷达、人格和成就。更换趣事只改变故事，其他事实相同。产出能重建的完整、稀疏、仅协作三类虚构模型样本，交给 T41、T53、T54。分别检查未知、零、空数组和超长中文，不能为演示填入假分。记录覆盖的规则、调参前后差异与未检验项，不将模拟结果写成真实分布。

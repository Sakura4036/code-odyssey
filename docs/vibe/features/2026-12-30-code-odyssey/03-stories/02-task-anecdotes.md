# T32 · 提取可追溯的程序员趣事

**功能** 2026-12-30-code-odyssey · **任务** T32 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/03-stories/02-task-anecdotes.md`

[S3 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §6.1、§6.5 · A07

**前置任务**　[T31](../03-stories/01-task-content.md)

**预计改动**　`src/analysis/stories/`、`content/stories/`、`tests/analysis/stories.*`

## 交付

实现首行分类、中英文关键词、同仓时间窗口、序列、行数、协作及数字彩蛋。只用可证事实，区分相似标题与确证回退。冲突去重后按稳定种子挑选 5–8 条或实际可用数，保留候补与原链接。规则规模对照 §9.1。

## 完成条件

复算 22:04 收工到 22:17 修正时区示例。镜像不加次数，只有合并时无此趣事。缺失行数、跨仓相似标题、否定词均不能误报。同一输入首次选择稳定。

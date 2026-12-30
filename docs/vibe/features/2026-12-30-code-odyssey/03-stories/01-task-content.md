# T31 · 让文案和规则可以审阅与构建

**功能** 2026-12-30-code-odyssey · **任务** T31 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/03-stories/01-task-content.md`

[S3 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §6、§7、§9.1 · A07

**前置任务**　[T26](../02-collection/06-task-export.md)

**预计改动**　`content/*.yaml`、`src/content/`、`scripts/build-content.*`、`docs/rules.md`、`tests/content/`

## 交付

先给出规则表，说明依赖事实、适用条件、排除项、打分或事件、并列处理、变化示例。用一个真实类型的规则跑通 YAML 到构建期 JSON，类型、引用和占位符校验失败时定位文件与键。表中参数引用 YAML，避免两套数值。

## 完成条件

分别构建合法样本、重复 ID、未知引用、无效阈值与拼错占位符。修改一句文案并重建，输出同步改变。确认无运行时外置配置依赖。

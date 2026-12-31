# T42 · 完成天台、港湾与时间图表

**功能** 2026-12-30-code-odyssey · **任务** T42 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/04-journey/02-task-port.md`

[S4 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §5.1–5.2 · A08、A09

**前置任务**　[T41](../04-journey/01-task-offline.md)

**预计改动**　`src/web/scenes/{city,harbour,cat}.ts`、`src/web/charts/{calendar,clock}.ts`、`assets/sprites/`、`tests/browser/calendar.*`

## 交付

按 V5 绘制灯窗、云月、码头、船体倒影和像素猫的承载面。暖色日历显示真实年度，悬停、焦点、触摸拖动均可查值。提交时钟联动天色，首屏不泄露结果，局部交互优先。

## 完成条件

分别用闰年、未结束年度和纯协作模型检查首尾日期、强度顺序、未来日期、悬停提示及空节点移除。录制天台到港湾与日历到时钟，检查猫咪落脚和月亮位置。用 2024 年 2 月 29 日和第 366 天实测键盘边界，禁止照搬 V5 的固定日数、占位及峰值。

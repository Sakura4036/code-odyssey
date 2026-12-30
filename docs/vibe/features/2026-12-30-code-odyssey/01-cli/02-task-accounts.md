# T12 · 选中当前账号、平台与年份

**功能** 2026-12-30-code-odyssey · **任务** T12 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/01-cli/02-task-accounts.md`

[S1 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §2.2、§4 · A01

**前置任务**　[T11](../01-cli/01-task-entry.md)

**预计改动**　`src/cli/session.ts`、`src/providers/{github,gitee}/identity.ts`、`src/providers/process.ts`、`tests/cli/session.*`

## 交付

通过参数数组调用 gh api 或 gitee api，只取所需身份字段。分别区分未安装、未登录、临时失败和显式选择的平台不可用。双登录可多选，年份缺省时问一次，冻结时区与截止时刻。

## 完成条件

用隔离的 CLI 替身记录调用参数，覆盖无登录、单登录、双登录与明确指定不可用平台。`npm start -- --year 2026 --platform github,gitee` 不重问这两项。日志不含凭据。

# T13 · 发现、补选与复用仓库

**功能** 2026-12-30-code-odyssey · **任务** T13 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/01-cli/03-task-scope.md`

[S1 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §2.2、§3.1 · A02

**前置任务**　[T12](../01-cli/02-task-accounts.md)

**预计改动**　`src/cli/repositories.ts`、`src/providers/*/discovery.ts`、`src/cache/selection.ts`、`tests/cli/scope.*`

## 交付

合并活动记录和近期分页候选，展示预选理由与新增标记。支持搜索、组织多选、明确指定和手动补入旧仓库，验证访问权限，最终排除优先。保留按平台、ID、年份隔离的选择并将确认结果交给采集入口。

## 完成条件

用含同名仓库、仅审查活动及漏选旧仓库的两轮记录运行向导。新增项可识别，旧排除项不回流。更换账号或年份不能继承无关选择。取消后不启动详情请求。

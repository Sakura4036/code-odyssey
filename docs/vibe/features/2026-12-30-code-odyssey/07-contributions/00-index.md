# S7 统一贡献度

[规格 R3](../spec.md) · [总览](../00-index.md) · 本页独占任务状态与验收证据。

任务并行采用以下接口。Source、Collaboration 增加 issues 和 merges 数组，缺失为未知。每项为 {platform,repoId,number,userId,at}，number 为正整数或非空字符串（Gitee 任务可能有字母）。事实新增 contributions、issues、merges、mergeCommits 数字。commits 含合并，merged 仍为本人 PR 已合并。complete 新增 issues、merges、contributions。days 每天含 contributions、commits、repositories，months 为贡献数，hours 为提交数。activeDays、streak、peakDay、peakMonth 按贡献，peakHour 按提交。缺贡献日历时仍可显示完整的提交时钟。完整的旧式模拟来源需显式补空数组。

| 任务 | 前置 | 状态 | 证据 |
| --- | --- | --- | --- |
| [T71 分支与提交](01-task.md) | S6 | doing | — |
| [T72 任务与合并事件](02-task.md) | S6 | doing | — |
| [T73 采集编排与命令行](03-task.md) | S6 | doing | — |
| [T74 全局和分组事实](04-task.md) | S6 | doing | — |
| [T75 规则与画像](05-task.md) | S6 | doing | — |
| [T76 旅程和图表](06-task.md) | S6 | doing | — |
| [T77 汇总和卡片](07-task.md) | S6 | doing | — |
| [T78 发现与范围](08-task.md) | S6 | doing | — |

## 组合验收

- [ ] L1 + L2 · A03、A05、A06、A14　定向回放验证分支、四类行为、去重、恢复和缺项。

- [ ] L2 + L4 · A07、A08、A10、A11、A14　定向验证 CLI、规则、日历、时钟、排序、汇总和真实下载。

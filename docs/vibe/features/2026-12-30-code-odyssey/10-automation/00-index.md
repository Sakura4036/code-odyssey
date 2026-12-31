# S10 无人值守年报与采集复盘

[规格 R5](../spec.md) · [总览](../00-index.md) · [年报复盘](../../../../agents/year-report-retro.md) · [运行说明](../../../../../README.md)

| 任务 | 前置 | 状态 | 验收证据 |
| --- | --- | --- | --- |
| T101 定位主要成本并修正进度 | S9 | done | 冷启动第 101 分钟，Gitee 已发出 6,918 次请求。日志和行评 3,044 次，增删 2,692 次，历史 1,042 次，分支及其他列表 140 次。按仓库数外推的全局剩余时间已移除。 |
| T102 大仓库批量查询与同轮恢复 | T101 | done | 45 个虚构分支头的批次峰值并发从 1 到 2，保持顺序。12 条 PR 行评中 1 条超时，只重复该条。缺页、重复游标、未知作者历史不补零。 |
| T103 一次采集双份输出和自动对照 | T102 | done | 断开输入的 CLI 回放完成双份生成、二次缓存命中、前次比较和同名保护。默认缺项失败，显式保留时未知类别不补零。排除、补仓和 Fork 身份验证通过。 |
| T104 离线交付与真实规模验证 | T103 | done | 离线导出的 1080×1440 PNG 与页面实际下载逐字节一致。真实 GitHub 无输入命令在热缓存下用时 893 秒，33 仓均完成。HTML、JSON 的全部展示事实与独立采集结果逐项一致，PNG 尺寸正确。该轮启动于分支批次并行调整前，不能用来推算双平台冷启动或最终版本提速。 |

## 定向验证

macOS，执行 `npm run examples`、`npm run typecheck`。以下两组分别通过 148 和 5 项，含示例重建一致性。浏览器使用本地 Chromium 1248。未运行全量测试，Windows 按用户安排后测。个人事件和报告不入库。

```sh
npm test -- tests/collect/{failures,collaboration,requests,resume,commits,large-github,stats}.test.ts tests/cli/{session,scope,entry,discovery,process}.test.ts tests/integration/{files,cli,export,examples}.test.ts tests/analysis/{mirrors,facts}.test.ts
npm test -- tests/browser/{unattended,scopes,examples}.test.ts
```


## 计时边界

独立运行参数为 `npm start -- --auto --platform github --year 2026 --png --export-json`，标准输入关闭。身份与选仓 17 秒，采集 874 秒，其余约 2 秒。包含 1,330 个唯一分支头的大仓库由程序自动核实。双平台全量刷新是另一次开发对照，使用了更长的调度间隔，单独交付个人报告与耗时记录。

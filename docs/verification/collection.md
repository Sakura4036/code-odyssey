# 采集和统计验证

先用[规格 §3.3](../spec.md#33-可复算的边界样例)的小样本复算，再测大仓库。真实对照只用已授权的首个仓库。固定账号、仓库、年份、时区、截止时间、分支头和限速配置。分支头有变化时，两轮结果不可直接比较。只记录汇总和差异，个人样本留在版本库外。

## 数字对不上时

| 现象 | 核对方法 |
| --- | --- |
| 报告与平台贡献格不同 | 先按[四类贡献](../usage.md#年度贡献度怎么算)分别比较，再查[全局去重](../../src/analysis/facts.ts)。只看默认分支的非合并提交会漏掉其他分支、合并提交和协作。无法核实的差额单列 |
| 合并次数不对 | [检查操作者和实际合并时间](../../src/collect/collaboration.ts)。同一人可能留下相差几秒的重复日志。先按 PR 创建日期筛选会漏掉跨年合并。操作者冲突时保留未知 |
| 分支很多却查不到本人提交 | [检查分支头和祖先](../../src/collect/commits.ts)。Gitee 的作者筛选可能漏掉已关联的提交。用分页样本覆盖其他作者、合并提交和双亲历史，比较完整 SHA 序列 |
| 重试后请求激增 | [同一轮重试](../../src/collect/run.ts)应复用已成功的 PR 明细，整类核实后释放。完整模式下一轮重新枚举可变事件。遇到平台拦截时[停止该平台请求](../../src/collect/requests.ts)，恢复访问后再补缺项 |

只改文案或奖励时，先确认已有数据能证明新增条件。改动归属、时间或去重规则时，从原始事件重算。汇总数字无法还原事件。

## 对照 Gitee 精简模式

1. 用完整刷新得到的事件作基准。按 SHA 比提交，按仓库和编号比任务与 PR，按操作者和时间比合并与审查。把截止后新增、时间偏差和跨日差异分开列。
2. [快照](../../src/collect/fast.ts)只能在本轮分支查询成功后复用。模拟权限丢失、新增仓库、分支回退、改署名、重试缺项和跨日动态。按[分支筛选规则](../spec.md#24-gitee-精简采集)核对抽查与扩大查询的条件。
3. 分别记录空缓存、已有详情和本地 Git 的行数覆盖率。单条提交可能改动大量代码，缺少详情时不能推断全年总行数、净增方向或零删除。增删缺项不影响已核实的贡献日历。
4. 对照逐日数据、热力图、人格与实际下载的角色卡。

## 测量耗时

分别测首次运行、日常重跑和故障恢复。自动模式用关闭标准输入的正式命令运行，确认无需临时选仓或处理失败。[双份输出测试](../../tests/integration/export.test.ts)检查一次采集能否生成两份报告，并在重跑时保留原件。

- [计时](../../src/cli/timing.ts)按平台和请求类别记录请求数、响应条数、并发峰值和实际耗时。把额外探测和交叉验证单列。小仓库先完成时，按仓库数推算剩余时间会偏短。
- 完整核验可以复用同账号、同仓库、同 SHA 的增删数。`--refresh` 会绕过缓存。每千次请求按 750 毫秒间隔估算约 12.5 分钟，按 334 毫秒约 5.6 分钟。两者都没计入响应等待、并发占用和退避。
- [分支遍历](../../src/collect/commits.ts)先固定分支头，再处理尚未覆盖的历史。Gitee 大批分支先读 10 条，祖先不全时从同一 SHA 重读 100 条。短页能省流量，长历史可能多一次请求。
- [GitHub](../../src/providers/github.ts)批量查询作者，随 PR 列表读取本人审查，超页再查明细，按仓库查行评。[大仓库测试](../../tests/collect/large-github.test.ts)覆盖空历史、缺失、乱序和重复游标。

[虚构回放](../../tests/performance/replay.ts)用于比较结果和请求量。线上耗时须用独立空缓存实测。

## 定向测试

在项目根目录用 npm 启动集成测试。浏览器测试需要先[安装 Chromium](../../README.md#开发与验证)。

```sh
npm test -- tests/collect/commits.test.ts tests/collect/collaboration.test.ts tests/collect/requests.test.ts tests/collect/failures.test.ts tests/collect/resume.test.ts tests/analysis/facts.test.ts
npm test -- tests/integration/export.test.ts
npm run build:content
npm test -- tests/analysis/awards.test.ts tests/browser/reveal.test.ts tests/browser/album.test.ts tests/browser/rarity.test.ts
```

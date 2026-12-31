# S1 · 登录与仓库选择

**功能** 2026-12-30-code-odyssey · **阶段** S1 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/01-cli/00-index.md`

[计划总览](../00-index.md) · [规格 v0.1](../spec.md) · 无前置阶段，实施指令后开始

从命令行确认一次真实或模拟的采集范围，尚不拉取全年详情。

## 任务

本表独占任务状态、观察结果和证据。任务链接指向静态定义，阶段状态只在总览维护。

| 任务 | 任务前置 | 状态 | 实际观察与证据 |
| --- | --- | --- | --- |
| [T11 启动 CLI 并查看帮助](01-task-entry.md) | 无 | done | c16c78b + S1 入口改动。含空格干净副本 npm install、帮助和版本 0.1.0 正常，npm test -- tests/cli/entry.test.ts 6/6。git check-ignore 验证默认文件和序号，测试与示例可跟踪。 |
| [T12 选中当前账号、平台与年份](02-task-accounts.md) | T11 | done | efb4700 + S1 账号改动。session 与 process 定向测试首轮 8/8，单平台与双平台实机身份及字段见 L3。进程默认 120 秒和 32 MiB，超限、截断与取消均不透传输出。 |
| [T13 发现、补选与复用仓库](03-task-scope.md) | T12 | done | 首轮 25/25 后早审发现改名排除与同轮排除请求问题，现已验证稳定 ID 及验证前排除，见 A02。 |

## 组合验收

在本阶段整合后的同一候选执行以下检查，逐项追加版本、入口、实际观察与证据。未通过时记录首个不符点与下一步。

- [x] **A01 · L2**　在不含 gh、gitee 的临时环境运行帮助，再分别提供零、一个、两个已登录的替身。看到帮助、登录引导、可用账号或多选，显式不可用的平台不会被静默移除。覆盖平台前缀、输出目录、清理互斥与取消。

  通过。efb4700 和 S1 工作区，Node 24.18，入口 6 例与 session 7 例。空 PATH 下帮助可用，无工具、单端、双端、取消和显式缺端均符合预期。

- [x] **A02 · L2**　连续启动两次向导，再切换账号。比对实际确认清单和保存的选择，手动补入与排除有效，账号互不污染。回顾往年时能区分该年证据、近期活动和未验证范围。

  通过。7ee7157 后早审新增按稳定 ID 识别改名与同名新仓、显式排除项零请求，scope、selection 与采集缓存等复验 32/32。再补 Gitee 活动独有的已排除仓库，修复前误发核验请求，修复后合并定向复验 48/48。

  通过。npm test -- tests/cli/scope.test.ts tests/cli/selection.test.ts tests/cli/discovery.test.ts 的临时 HOME 连续回放，新候选可见，手动补仓和排除在重跑保留，临时范围、换账号和年份隔离。Fork 缺来源的反例先失败，确认后补查并校验 ID 后通过。

- [x] **A12 · L2**　替身输出含 2 MiB 无关内容的合法 JSON 和超限响应。前者读完整，后者能取消并返回独立错误类别，无敏感字段外泄。

  通过。tests/cli/process.test.ts 4/4，替身分别输出 2 MiB、超过测试上限、超时、取消和带错 GraphQL，完整 JSON 保留末尾字段，错误不回显正文。

- [x] **A01、A02 · L3**　在每个已有授权与样本的平台核对一次身份、目标年候选和 T12 审查字段，到选仓确认处停止。记录观察或按总览列出环境缺口。未取得的能力只能走未知分支。

  通过。实际 gh 2.102.0 与 gitee 0.3.3 经 /user 核对稳定 ID 和登录名，双平台显式年份无重问。GitHub contributionsCollection 有 2026 年候选，本人审查贡献为零。经往年本人发起的 PR 核对 reviews 的 id、user.id、state、submitted_at 及 comments 的 id、user.id、path、created_at。Gitee 的 /user/repos 配合事件只作候选，近期事件实测翻页重复。operate_logs 为不分页的操作列表，实测 check_pass 有 id、user.id、created_at，忽略指派和合并。diff_comment 返回空，正例待继续查。两端从头 SHA 按页查询后按关联 ID 和作者时间过滤，未用提交者时间截断。 npm start -- --year 2026 --platform github,gitee --no-open 输入 all gitee、done、q，确认页有 68 个已选和 79 个未选，另跳过两个无默认分支仓库，6 次发现及身份请求后退出 130，无详情请求。

全部通过后在总览记录本阶段验收，再进入 [S2 完整采集与统计](../02-collection/00-index.md)。

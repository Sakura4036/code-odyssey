# T11 · 启动 CLI 并查看帮助

**功能** 2026-12-30-code-odyssey · **任务** T11 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/01-cli/01-task-entry.md`

[S1 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §2.1–2.3 · A01、A12

**前置任务**　无

**预计改动**　`package.json`、`package-lock.json`、`tsconfig.json`、`src/cli/`、`tests/cli/entry.*`、`.gitignore`、`AGENTS.md`

## 交付

建立单个 TypeScript 项目，让 npm start 进入向导。帮助与版本在创建平台进程前返回。按 §2.3 将重复参数、平台前缀与目录归一化，保留需在选定平台后再消歧的输入。先识别只读帮助、版本与独立清缓存模式。清理入口由 T23 接通，在此之前只检验参数分流，不启动向导或宣称清理成功。年份、平台与时区非法时给出可修正的错误。将错误类别与展示文案分开。

## 完成条件

在干净源码副本执行 `npm install`、`npm start -- --help`、`npm start -- --version`。移除测试环境 PATH 中的平台工具后帮助仍可用。覆盖未来年份、非法时区、未知平台前缀、重复选择、清理与生成互斥，以及带空格目录。非法组合不得启动采集或改写文件。用 `git check-ignore` 确认默认报告、同名序号与依赖被忽略，示例和测试 JSON 仍可跟踪。把实际跑通的定向测试命令补入根指南。

# T11 · 启动 CLI 并查看帮助

**功能** 2026-12-30-code-odyssey · **任务** T11 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/01-cli/01-task-entry.md`

[S1 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §2.1 · A01

**前置任务**　无

**预计改动**　`package.json`、`package-lock.json`、`tsconfig.json`、`src/cli/`、`tests/cli/entry.*`

## 交付

建立单个 TypeScript 项目，让 npm start 进入向导。帮助与版本在创建平台进程前返回。解析第 2.1 节参数并保留未回答的输入，年份、平台与时区非法时给出可修正的错误。将错误类别与展示文案分开。

## 完成条件

在干净目录执行 `npm install`、`npm start -- --help`、`npm start -- --version`。移除测试环境 PATH 中的平台工具后帮助仍可用。对照非法年份与合法组合，确认无意外采集和文件写入。

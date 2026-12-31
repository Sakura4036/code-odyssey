# 代码奇旅开发指南

先运行 `git status --short --branch`，保留已有改动。对照[产品规格](docs/spec.md)、调用方和测试确认预期。遇到分歧，给出一个会产生不同结果的输入。规格 §9 记录已确认决策，§9.1 只列候选。

## 找到要改的地方

| 任务 | 源码 | 先读 |
| --- | --- | --- |
| 参数、选仓和本地状态 | [cli](src/cli/)、[state](src/state/) | [使用指南](docs/usage.md) |
| 平台请求、采集和缓存 | [providers](src/providers/)、[collect](src/collect/)、[cache](src/cache/) | [采集验证](docs/verification/collection.md) |
| 统计、故事和奖励 | [analysis](src/analysis/)、[content](src/content/)、[文案与配置](content/) | [内容规则](docs/rules.md) |
| 打包、文件输出和页面 | [report](src/report/)、[output](src/output/)、[web](src/web/) | [界面验证](docs/verification/web.md) |

算法用 TypeScript，文案和配置用构建时校验的 YAML。修改统计时先按规格 §3.3 核对全局 SHA、仓库分组和缺项，再比对故事、图表、末页与 PNG。

如需拆分任务，阶段状态写在计划总览，任务状态与验收证据写在阶段索引。本机的 `docs/vibe/` 存放过程记录。公开文档使用仓库相对链接，保留原型快照并注明采用范围。

## 保护个人数据

- 真实采集只在授权范围内复用平台 CLI。先核对首仓身份、范围和结果，再扩大样本。记录排除项和恢复方法，跳过受保护目标并报告。
- 按规格 §4 汇总孤立失败。遇到系统性错误或写入结果不明时先停下核对。不要修改数据或绕过保护来通过检查。
- 测试和[公开示例](examples/)只用虚构数据。不要提交凭据、私有仓库材料、个人报告、缓存或真实提交样本。

## 验证改动

按 [README](README.md) 准备 Node.js 22+、依赖和 Chromium。先运行受影响模块的测试，全量测试先征得用户同意。

```sh
npm test -- tests/cli/entry.test.ts
npm run typecheck
npm run test:compat
```

将第一行替换为对应测试文件。改动分析、内容、字体、打包或页面后，用 `npm run examples` 重建示例，核对示例与正式报告。界面验收从生成的 HTML 开始，动效看连续录屏，导出检查实际下载的 PNG。

记录入口、输入、观察结果和未测范围。改文档时核对链接和引用文件。提交前运行 `git diff --cached --stat` 和 `git diff --cached --check`。

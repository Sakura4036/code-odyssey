# Code Odyssey · 代码奇旅

这一年，你最常在几点提交代码？你在哪个仓库提交得最多？

代码奇旅把你在 GitHub 和 Gitee 的记录做成一份像素风年报。可以只选一个平台，也可以合在一起看。采集时需要联网，生成后用浏览器打开一个 HTML 文件就能离线重看。

![凌晨扛把子的贡献日历。月光下的小船驶过灯塔，全年 421 次贡献点亮了 114 天。](docs/images/calendar.png)

## 在线体验

点击任意角色卡，选「启航」开始旅程。三份示例都用虚构数据生成，无需安装或登录。

| [凌晨扛把子](https://sakura4036.github.io/code-odyssey/night.html) | [仓库分身王](https://sakura4036.github.io/code-odyssey/ranger.html) | [审码神探](https://sakura4036.github.io/code-odyssey/guard.html) |
| :---: | :---: | :---: |
| [![凌晨扛把子角色卡](docs/images/night.png)](https://sakura4036.github.io/code-odyssey/night.html) | [![仓库分身王角色卡](docs/images/ranger.png)](https://sakura4036.github.io/code-odyssey/ranger.html) | [![审码神探角色卡](docs/images/guard.png)](https://sakura4036.github.io/code-odyssey/guard.html) |
| 404 次提交，高峰在凌晨 4 点 | 12 个仓库，8 种仓库主语言 | 提交了 32 次，贡献度怎么到了 99？ |

用方向键、滚轮或滑动翻页。想先看结局？从目录跳到「年度人格」，在雪岭开宝箱。到了末页，可以展开年度汇总，也可以换称号、配色和画幅，单独下载角色卡，或预览并下载带有日历、时钟、仓库和协作数据的年度长图。

想离线体验？下载或克隆仓库后，用浏览器打开 [examples](examples/) 里的任一 HTML 文件。

## 生成自己的年报

准备好 Node.js 22 或更高版本和 npm。安装并登录一个平台的命令行工具即可。GitHub 用 `gh auth login`，Gitee 用 `gitee auth login`。已登录可跳过。

```sh
git clone https://github.com/Sakura4036/code-odyssey.git
cd code-odyssey
npm ci
npm start
```

核对终端里的 `@登录名`，选年份和仓库。第一次可以只选一个熟悉的仓库。输入 `done` 查看清单，再输入 `y` 开始采集。

完成后，工具会尝试用浏览器打开当前目录里的 `code-odyssey-YYYY.html`。同名文件会自动编号，旧年报会保留。

**分享前先检查内容。** HTML 和 JSON 可能包含私有仓库名、提交标题、链接和登录名。年度长图会显示排名前五的仓库名，可能包含私有仓库。想隐藏仓库名，请选「下载角色卡」。修改或清空昵称对两种图片都有效。

## 跳过向导

安装并登录后，在项目目录运行下面的命令，按本机时区生成今年的年报。自动模式使用已登录的平台，完成后打印文件路径。

```sh
npm start -- --auto --output "../年报"
```

### Gitee 年报快速生成

```sh
npm start -- --auto --platform gitee --fast
```

`--fast` 会精简查询，可能漏掉部分提交或审查，增删行数只统计已核实的部分。需要完整核验时去掉 `--fast`。已有本地仓库可用 [`--git-root` 补充行数](docs/usage.md#gitee-年报快速生成)。

## 贡献度怎么算？

**年度贡献度 = 提交数 + 创建 Issue 数 + 发起 PR 数 + 执行合并 PR 数**

同一年里，你发起一个 PR，又亲手合并它，算两次贡献。如果还产生了你署名的合并提交，再加一次。同一提交出现在多个分支、仓库或平台，全年只算一次。

审查和行评单独展示。即使全年只有审查记录，也能生成年报。

[查看统计规则](docs/usage.md#年度贡献度怎么算) · [指定仓库和组织](docs/usage.md#交互选择年份和仓库) · [自动导出 PNG](docs/usage.md#自动生成) · [处理缺失数据和缓存](docs/usage.md#中断失败与缓存)

## 开发与验证

`npm start -- --help` 查看参数，`npm start -- --version` 查看版本。`npm run examples` 用正式报告程序重建三份虚构示例。

```sh
npm run typecheck
npm test -- tests/cli/entry.test.ts
npx --no-install playwright install --only-shell chromium
npm run test:compat
npm test -- tests/integration/examples.test.ts tests/browser/examples.test.ts
```

首次安装 Chromium 需要联网。最后一条命令会在隔离目录重建并比对示例，断网回放并下载角色卡。Linux 系统依赖见 [CI 配置](.github/workflows/compat.yml)。Windows 已配置 CI，尚未实机验证。

[使用指南](docs/usage.md) · [开发指南](AGENTS.md) · [产品规格](docs/spec.md) · [内容规则](docs/rules.md) · [采集验证](docs/verification/collection.md) · [界面验证](docs/verification/web.md)

项目作者 [@Sakura4036](https://github.com/Sakura4036) · [Apache-2.0 许可](LICENSE) · [第三方声明](THIRD_PARTY_NOTICES.md)

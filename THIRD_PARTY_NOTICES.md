# Code Odyssey · 第三方软件与素材清单

项目采用 [Apache License 2.0](LICENSE)。第三方组件保留各自的许可和版权声明。表中的 npm 版本取自 [package-lock.json](package-lock.json)。

## GitHub 项目链接

[页眉图标](src/web/styles/project.css)使用 [Octicons mark-github-16](https://github.com/primer/octicons/blob/main/icons/mark-github-16.svg)，MIT 许可与版权声明随样式嵌入 HTML。

## 离线报告内嵌的字体

| 字体 | 来源与锁定版本 | 字重与文件 | 许可 |
| --- | --- | --- | --- |
| Fusion Pixel 12px Proportional SC | [@fontsource/fusion-pixel-12px-proportional-sc](https://fontsource.org/fonts/fusion-pixel-12px-proportional-sc) 6.0.2 | 400 normal，5 个 WOFF2 文件 | SIL OFL 1.1 |
| Noto Sans SC | [@fontsource/noto-sans-sc](https://fontsource.org/fonts/noto-sans-sc) 6.0.1 | 400 normal，102 个 WOFF2 文件 | SIL OFL 1.1 |

[字体打包程序](src/report/font.ts)读取两个包的 `400.css` 与 `LICENSE`，将字体 URL 替换为原始 WOFF2 文件的 Base64 数据，并把每个包的完整授权文本放在对应 CSS 前的注释中。角色卡的[字体加载和字形检查](src/web/card/font.ts)使用同一组内嵌字体。系统字体仅按设备可用性调用。

[正式构建](src/report/bundle.ts)生成的个人 HTML 和[夜间](examples/night.html)、[多仓](examples/ranger.html)、[协作](examples/guard.html)三份示例都包含上述字体与声明。再次分发 HTML 时请保留内嵌的版权和许可注释。下载的 PNG 只包含栅格化的图像，统计 JSON 只包含报告数据，两者均不含字体文件。

两个字体包的版权及保留名称声明如下。共同的 OFL 正文在文末列出一次。

```text
Fusion Pixel Font
https://github.com/TakWolf/fusion-pixel-font

Copyright (c) 2022, TakWolf (https://takwolf.com).
```

```text
Noto Sans SC

Copyright 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'
```

## 旅程、徽章与角色卡美术

[旅程 V5](docs/prototypes/night-prototype-v5.html) 和[雪岭 V7](docs/prototypes/summit-prototype-v7.html) 是场景、图鉴和角色卡的设计参考。[构建程序](src/report/bundle.ts)从 [Web 入口](src/web/entry.ts)打包，不读取原型。

| 画面 | 本仓库中的实现 |
| --- | --- |
| 旅程场景、猫与换装 | [像素绘制](src/web/scenes/art.js)、[服饰](src/web/scenes/outfits.ts) |
| 徽章与雷达 | [徽章绘制](src/web/summit/badges.ts)、[雷达](src/web/summit/radar.ts) |
| 角色卡风景、职业肖像和装饰 | [风景](src/web/card/art.ts)、[肖像](src/web/card/portrait.ts)、[卡面绘制](src/web/card/render.ts)、[装饰配置](content/decor.yaml) |

这些画面由项目内的绘制代码、样式和配置生成。未发现另行打包的外部图片、精灵图或音频文件。此处记录仓库中可核对的素材来源，不推断原型作者或另行指定权利人。[公开示例](scripts/examples.ts)使用[虚构数据](tests/fixtures/profiles/index.ts)。个人报告中来自用户仓库的标题、名称及链接不属于这份素材清单。

## 安装、构建与测试依赖

运行 `npm ci` 后，可在 `node_modules` 查看各包的授权文件。源码不含此目录，离线报告也无需安装这些工具。

| 包 | 版本 | 用途 | 许可 |
| --- | --- | --- | --- |
| esbuild、对应平台的 @esbuild/* | 0.28.2 | 打包浏览器脚本 | MIT |
| tsx | 4.23.18 | 在 Node.js 中运行 TypeScript | MIT |
| yaml | 2.9.1 | 构建时解析内容规则 | ISC |
| fsevents | 2.3.3 | macOS 可选文件事件依赖 | MIT |
| typescript | 6.0.3 | 静态类型检查 | Apache-2.0 |
| @types/node | 22.20.5 | Node.js 类型声明 | MIT |
| undici-types | 6.21.0 | 网络接口类型声明 | MIT |
| playwright、playwright-core | 1.66.0 | 浏览器验收 | Apache-2.0 |

Node.js、npm、平台命令行工具 `gh` 和 `gitee`、测试浏览器及操作系统打开工具由运行环境提供。项目不随源码或示例分发这些可执行程序。

## SIL Open Font License 1.1

```text
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

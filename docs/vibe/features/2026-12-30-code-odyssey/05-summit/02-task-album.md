# T52 · 让不同稀有度在小徽章上可辨

**功能** 2026-12-30-code-odyssey · **任务** T52 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/05-summit/02-task-album.md`

[S5 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §6.2 · A09、A10

**前置任务**　[T51](../05-summit/01-task-reveal.md)

**预计改动**　`src/web/summit/{album,badges}.ts`、`assets/badges/`、`tests/browser/album.*`

## 交付

表现普通、稀有、史诗、传说、隐藏的轮廓、边框、材质和特效。实现全部、已解锁、未解锁、隐藏筛选，以及灰色锁定、线索和问号。图鉴与主页面读同一份奖励状态。

## 完成条件

桌面与窄屏逐项对照 V7，静态小图仍有层级差异。开箱前后切换筛选和返回，已获总数正确，未揭晓项不会在标题、说明或可访问标签中提前暴露。

# T51 · 在雪岭揭晓人格与六维

**功能** 2026-12-30-code-odyssey · **任务** T51 · **本地权威位置** `docs/vibe/features/2026-12-30-code-odyssey/05-summit/01-task-reveal.md`

[S5 阶段与状态](00-index.md) · [规格 v0.1](../spec.md) §5、§6.2 · A09、A10

**前置任务**　[T44](../04-journey/04-task-motion.md)

**预计改动**　`src/web/summit/{hero,radar,unlock}.ts`、`assets/sprites/summit/`、`tests/browser/reveal.*`

## 交付

以 V7 为准呈现主称号、证据标签、六维雷达及代表成就。实现猫咪换装、按资格开箱、多项逐个揭晓和星空收集。可切回主称号和已解锁称号，进度与切换界面分离。

## 完成条件

分别加载零、一、多项隐藏资格，快速重复开箱并前后导航。未获资格的称号不可选，回看不重复领奖，减少动态模式可直接读出相同结果。

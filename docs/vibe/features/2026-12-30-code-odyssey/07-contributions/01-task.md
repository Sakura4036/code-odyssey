# T71 分支与提交

[阶段 S7 统一贡献度](00-index.md) · [规格 R3 §3、§4、A14–A15](../spec.md)

前置 S6。预计文件为 src/collect/commits.ts、tests/collect/commits.test.ts。

## 交付和完成条件

枚举全部远端分支，固定头 SHA，复用完整祖先，保留合并提交。分页缺失、父图不完整、重复页须失败。 使用对应定向验证，实际结果只写阶段索引。

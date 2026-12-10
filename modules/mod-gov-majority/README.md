# mod-gov-majority

**多數決背書引擎（Majority Quorum >50%）**（類別：`governance`）

透過 core/pkg/pqcledger 的 MajorityPolicy 自動產生過半數 N-of-M 簽章政策，容忍近半數節點維護離線；與全體一致同意引擎互斥。

## 實作與整合說明

- 由 `core/pkg/pqcledger/extensions.go` 提供 `MajorityPolicy(mspIDs...)`。
- 保留鍵值命名空間：無（不額外佔用世界狀態鍵前綴）
- 相依模組：無
- 互斥模組：`mod-gov-unanimous`

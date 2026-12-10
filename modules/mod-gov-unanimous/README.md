# mod-gov-unanimous

**全體一致同意背書引擎（All-Org Unanimous）**（類別：`governance`）

透過 core/pkg/pqcledger 的 UnanimousPolicy 要求聯盟內每一個組織均須簽署背書；為避免策略矛盾，與多數決引擎互斥。

## 實作與整合說明

- 由 `core/pkg/pqcledger/extensions.go` 提供 `UnanimousPolicy(mspIDs...)`。
- 保留鍵值命名空間：無（不額外佔用世界狀態鍵前綴）
- 相依模組：無
- 互斥模組：`mod-gov-majority`

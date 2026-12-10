# mod-public-anchor

**公有鏈定期 Merkle Root 錨定（防全體串通）**（類別：`integration`）

實作 plan_dApp.md D4 延伸構想：將聯盟鏈周期性狀態摘要寫入外部公開不可變媒介，為外部買家與公眾提供獨立於聯盟之外的信任根。

## 實作與整合說明

- 僅上傳 32-byte Merkle Root，不洩漏任何聯盟內部業務明文資料。
- 保留鍵值命名空間：`ANCHOR:`
- 相依模組：無
- 互斥模組：無

# mod-zk-salted-commit

**零知識加鹽雜湊承諾與隱私欄位遮罩**（類別：`security`）

透過 core/pkg/pqcledger 的 SaltedCommitment 與常數時間比對 VerifySaltedCommitment，讓敏感欄位不上明文鏈卻保有可驗證不可否認性。

## 實作與整合說明

- 由 `core/pkg/pqcledger/extensions.go` 提供 `SaltedCommitment` 與 `VerifySaltedCommitment`。
- 保留鍵值命名空間：`ZKCMT:`
- 相依模組：無
- 互斥模組：無

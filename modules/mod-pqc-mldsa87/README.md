# mod-pqc-mldsa87

**ML-DSA-87 最高等級後量子簽章（NIST Level 5）**（類別：`security`）

整合 core/pkg/pqcledger 的 ML-DSA-87（CIRCL v1.6.3）驗章函式，提供相當於 AES-256 的後量子簽章安全等級，與傳統 ECDSA 相容模式互斥以確保純後量子合規。

## 實作與整合說明

- 由 `core/pkg/pqcledger/extensions.go` 提供 `ParseMLDSA87PublicKey` 與 `VerifyMLDSA87Signature`。
- 保留鍵值命名空間：`PQC87:`
- 相依模組：無
- 互斥模組：`mod-ecdsa-legacy-compat`

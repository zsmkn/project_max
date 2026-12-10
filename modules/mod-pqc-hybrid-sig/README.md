# mod-pqc-hybrid-sig

**雙層混合簽章（ECDSA P-256 + ML-DSA-65）**（類別：`security`）

強制要求高敏交易同時附帶既有 FIPS 186-4 ECDSA P-256 簽章與 FIPS 204 ML-DSA-65 簽章，任一驗證失敗即拒絕上鏈。

## 實作與整合說明

- 適用銀行、醫療與政府系統由傳統 PKI 平滑過渡至後量子密碼的雙軌驗證期。
- 保留鍵值命名空間：`HYBSIG:`
- 相依模組：`mod-pqc-auth`
- 互斥模組：無

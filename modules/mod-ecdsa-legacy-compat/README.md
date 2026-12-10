# mod-ecdsa-legacy-compat

**ECDSA P-256 傳統相容與基準對照組**（類別：`security`）

提供標準 NIST P-256 ECDSA 驗章支援，方便與既有硬體安全模組（HSM）互通或作為後量子效能評測對照組；不可與強制 Level 5 純後量子模組同時啟用。

## 實作與整合說明

- 對應既有 `pqc_bench_test.go` 中的 `BenchmarkVerify_ECDSA_P256` 對照路徑。
- 保留鍵值命名空間：`ECDSA:`
- 相依模組：無
- 互斥模組：`mod-pqc-mldsa87`

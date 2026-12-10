# mod-sbe-governance

CAF-26M 官方差異化狀態背書（State-Based Endorsement）治理模組，由 `core/pkg/pqcledger/sbe.go` 提供：

- `AndPolicy(mspIDs...)`：要求所有列出組織同時背書。
- `RequiredWithWitness(requiredMSP, witnessMSPs...)`：要求主責組織加上至少一個見證組織背書，單一見證組織離線時仍能維持系統可用性。

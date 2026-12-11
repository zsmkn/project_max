# mod-gov-circuit-breaker

**緊急熔斷與唯讀凍結機制（Circuit Breaker）**（類別：`governance`）

提供全域或模組級的緊急熔斷開關（Paused / Active），熔斷期間自動拒絕所有狀態寫入交易，僅保留查詢與鑑識稽核功能。

## 實作與整合說明

- 為聯盟鏈維運提供最後一道即時應變防線。
- 保留鍵值命名空間：`CBRK:`
- 相依模組：無
- 互斥模組：無

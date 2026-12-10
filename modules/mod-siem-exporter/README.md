# mod-siem-exporter

**企業 SIEM 資安日誌匯出（JSON / Syslog）**（類別：`integration`）

將鏈上與 Gateway 層的資安事件正規化為結構化 JSON 日誌串流，協助企業 SOC 團隊即時偵測異常簽章暴力嘗試或憑證異常使用。

## 實作與整合說明

- 無縫對接 AWS CloudWatch Logs、ELK Stack 與標準 Syslog 伺服器。
- 保留鍵值命名空間：`SIEM:`
- 相依模組：無
- 互斥模組：無

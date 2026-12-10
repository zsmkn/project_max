# mod-audit-hash-chain

**不可否認防竄改稽核雜湊鏈（Tamper-Evident Log）**（類別：`security`）

針對關鍵寫入與權限變更建立獨立連續雜湊鏈（H_n = SHA256(H_{n-1} || TxPayload)），即使在帳本匯出後亦可獨立驗證紀錄未被遺漏或抽換。

## 實作與整合說明

- 適合 ISO 27001、金融合規與數位鑑識稽核留存。
- 保留鍵值命名空間：`AUDCHN:`
- 相依模組：無
- 互斥模組：無

# mod-pqc-key-escrow

**門檻式金鑰託管與遺失復原（M-of-N Recovery）**（類別：`security`）

擴充 ForceRebindPQCKey 機制，將單一組織強制重綁升級為多組織門檻核准流程，並於鏈上記錄完整託管與復原審批軌跡。

## 實作與整合說明

- 降低單點治理組織遭入侵後任意替換使用者公鑰的風險。
- 保留鍵值命名空間：`ESCROW:`
- 相依模組：`mod-pqc-auth`
- 互斥模組：無

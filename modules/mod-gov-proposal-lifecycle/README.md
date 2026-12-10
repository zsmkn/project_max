# mod-gov-proposal-lifecycle

**鏈上治理提案與參數熱更新引擎**（類別：`governance`）

讓業務規則參數（如 scoring_config.json 內的扣分權重）可經由多方提案投票在鏈上透明更新，無需重新打包部署整個鏈碼。

## 實作與整合說明

- 所有參數演進歷史皆永久留存於世界狀態與稽核紀錄。
- 保留鍵值命名空間：`PROP:`
- 相依模組：`mod-sbe-governance`
- 互斥模組：無

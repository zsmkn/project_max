# mod-gov-rate-limiter

**組織級交易限流與防灌水配額（Rate Limiter）**（類別：`governance`）

透過滑動時間窗與組織配額上限，確保單一故障或惡意節點不會拖垮整體聯盟鏈的出塊延遲與 TPS。

## 實作與整合說明

- 與 Hyperledger Fabric Raft 排序批次參數搭配最佳化吞吐量。
- 保留鍵值命名空間：`RLIM:`
- 相依模組：無
- 互斥模組：無

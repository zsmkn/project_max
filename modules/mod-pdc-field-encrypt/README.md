# mod-pdc-field-encrypt

**Fabric 私有資料集合（PDC）機密分片**（類別：`security`）

透過 Hyperledger Fabric 原生 Private Data Collection 隔離機密資料，未獲授權的聯盟組織僅見雜湊證明而無法讀取明文內容。

## 實作與整合說明

- 適用於多組織共享流程但需保護商業機密或個資法合規的場景。
- 保留鍵值命名空間：`PDC:`
- 相依模組：無
- 互斥模組：無

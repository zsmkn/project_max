# mod-mtls-strict-pinning

**雙向 mTLS 憑證釘選與短效自動輪換**（類別：`security`）

於隔離式 Gateway 容器層強化雙向 TLS 身分驗證與憑證指紋白名單，並結合短效憑證策略縮短金鑰暴露視窗。

## 實作與整合說明

- 與 `isolatedGateways: true` 搭配達成零信任網路邊界防護。
- 保留鍵值命名空間：`MTLS:`
- 相依模組：無
- 互斥模組：無

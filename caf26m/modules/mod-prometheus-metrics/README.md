# mod-prometheus-metrics

**Prometheus + Grafana 可觀測性指標匯出**（類別：`integration`）

整合 Fabric 原生 Operations Endpoint 與 Gateway 自訂 Metrics，讓維運與口試展示能即時監看各組織吞吐量、錯誤率與節點健康狀態。

## 實作與整合說明

- 支援即時呈現五組織容錯切換與 Raft 領導者重選指標。
- 保留鍵值命名空間：`METRICS:`
- 相依模組：無
- 互斥模組：無

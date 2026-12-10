# mod-rest-openapi

**OpenAPI 3.1 / Swagger 自動文件與 SDK 產生器**（類別：`integration`）

降低前端與外部系統串接門檻，開發者免手寫 API 文件即可透過標準 OpenAPI 規格測試各組織隔離 Gateway 端點。

## 實作與整合說明

- 自動依每個組織的 `roleSlot` 標註對應可呼叫的寫入端點。
- 保留鍵值命名空間：無（不額外佔用世界狀態鍵前綴）
- 相依模組：無
- 互斥模組：無

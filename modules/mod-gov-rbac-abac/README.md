# mod-gov-rbac-abac

**細粒度角色與屬性存取控制（RBAC / ABAC）**（類別：`governance`）

超越單純 MSP 組織層級判斷，進一步檢查呼叫者憑證內嵌的屬性宣告（如 `role=inspector`、`region=north`），落實最小權限原則。

## 實作與整合說明

- 可與 `core/pkg/pqcledger.RequireOrg` 組合實作多層存取防護。
- 保留鍵值命名空間：`RBAC:`
- 相依模組：無
- 互斥模組：無

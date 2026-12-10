# CAF-26M Core Templates (`core/templates/`)

此目錄收納由 `consortium.yaml` 驅動產生之泛化網路與憑證隔離 Gateway 樣板邏輯，供 `cli/assemble.mjs` 裝配器使用：

- `network/orgs.env`：依 `consortium.yaml` 的組織數量、MSP ID 與連接埠動態產出，對應原 `network/scripts/orgs.sh`。
- `gateway/compose-gateways.yaml`：為每個組織產出獨立 Gateway 容器，強制唯讀掛載各組織專屬 MSP 憑證（`:ro`），並保留 `PQC_TLS_GROUP=X25519MLKEM768` 與內部 loopback（`127.0.0.1`）埠隔離。
- `chaincode/main.go`：依拓樸排序後的啟用模組清單，透過 `pqcledger.BuildChaincode(...)` 動態註冊所有業務合約。

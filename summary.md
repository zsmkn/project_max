# CAF-26M（集成聯盟框架・二六式・模組型）開發階段總結

> **日期**：2026-12-10 ～ 2026-12-11
> **開發分支**：`feat/caf-26m-modular`（`main` 分支完全未變動，維持凍結基線 `d30cc2d`）
> **線上工作坊（GitHub Pages）**：https://zsmkn.github.io/project_max/

---

## 一、核心成果一覽

1. **核心安全底座抽離（`caf26m/core/pkg/pqcledger/`）**
   - 將既有 `chaincode/vehicle` 的 ML-DSA-65 公鑰登記（持有證明）、版本化換鑰、治理強制重綁、差異化狀態背書（`AndPolicy`、`RequiredWithWitness`）與鏈碼事件封裝抽離為共用 Go 套件。
   - 新增外掛介面 `LedgerModule`（`ModuleID()`、`KeyNamespaces()`、`Contract()`）與具鍵值命名空間防撞檢查之 `BuildChaincode(...)`。
   - 擴充 `extensions.go`：實作 NIST Level 5 `ML-DSA-87` 驗章、`MajorityPolicy`、`UnanimousPolicy`、`ThresholdPolicy` 與加鹽雜湊承諾 `SaltedCommitment`。
   - 既有 `chaincode/vehicle` 已改引用 `caf26m/core/pkg/pqcledger` 並完成 vendoring，`go 1.22.0` 與 `github.com/cloudflare/circl v1.6.3` 維持鎖定。

2. **目錄收斂至單一 `caf26m/` 與 20 個真實生效模組（零空殼）**
   - 所有框架檔案統一收斂於 `caf26m/`（不污染原專案根目錄），包含 `core/`、`cli/`、`modules/`、`registry/`、`schemas/`、`examples/`、`workshop-ui/`、`launch.bat`、`launch.sh`。
   - 建立 JSON Schema（`module.schema.json`、`consortium.schema.json`、`registry.schema.json`）、SHA-256 雜湊工具（`caf26m/cli/hash-module.mjs`）與市集校驗工具（`caf26m/cli/validate-registry.mjs`）。
   - 市集收斂為 **20 個每一顆皆有實際產出效果的官方模組**：
     - **密碼安全（5）**：`mod-pqc-auth`、`mod-pqc-mldsa87`、`mod-ecdsa-legacy-compat`、`mod-zk-salted-commit`、`mod-mtls-strict-pinning`
     - **治理背書（4）**：`mod-sbe-governance`、`mod-gov-unanimous`、`mod-gov-majority`、`mod-gov-circuit-breaker`
     - **業務領域（3）**：`mod-vehicle-history`（二手車 5 組織）、`mod-asset-audit`（高價資產稽核 3 組織）、`mod-hoyo-attestation`（結合 `Hoyo_hub` 抽卡／裝備評分／2.5D 立繪存證 4 組織）
     - **前端介面抽象化（5）**：`mod-ui-org-portal`、`mod-ui-audit-explorer`、`mod-ui-live-monitor`、`mod-ui-theme-soft`、`mod-ui-theme-dark`
     - **外部整合（3）**：`mod-sse-events`、`mod-webhook-dispatcher`、`mod-prometheus-metrics`

3. **`caf26m` 裝配器與前端 HTML 抽象化產生器**
   - `caf26m/cli/assemble.mjs` 讀取 `consortium.yaml`，自動進行拓樸相依展開、互斥檢查、鍵值命名空間防重疊、必填角色槽位與埠號衝突驗證。
   - 產出完整專案至 `dist/<project-name>/`：
     - `chaincode/main.go` + `go.mod`（自動註冊勾選之 Go 業務合約）
     - `network/orgs.env` + `gateway/compose-gateways.yaml`（憑證唯讀隔離＋PQC TLS＋安全／整合旗標）
     - `config/governance_policy.json`（及選用之 `webhook.json`、`scoring_config.json`、`monitoring/prometheus.yml`）
     - **`web/{index.html, styles.css, app.js}`**（由 `caf26m/cli/lib/web-generator.mjs` 依組織、通道、加密協議、合約函式與勾選之 UI 主題／元件自動產出專屬前端入口）

4. **現代簡約柔和風格工作坊前端 ＋ 本機啟動器（CurseForge Local Mode）**
   - **工作坊首頁（`caf26m/workshop-ui/index.html`）**：支援 3 組跨領域範本（二手車 5 組織、資產稽核 3 組織、HoYo Hub 4 組織）＋ **`✨ 從零自訂`** 空白專案模式、相依聯動勾選、衝突自動鎖定、即時埠號衝突檢查與匯出 `consortium.yaml`。
   - **使用說明頁（`caf26m/workshop-ui/guide.html`）**：給非區塊鏈背景讀者的四步驟教學與白話名詞小辭典。
   - **開發者文件頁（`caf26m/workshop-ui/dev.html`）**：`LedgerModule` Go 介面範本、`pqcledger` SDK 函式表、Gateway 注入環境變數表與 PR 上架清單。
   - **本機啟動器（`caf26m/launch.bat` / `caf26m/cli/launcher.mjs`）**：零依賴啟動 `http://127.0.0.1:4260`，提供環境健檢燈號、一鍵組裝並 `go build`、`dist/` 實例管理與 **「🌐 預覽前端」** 即時檢視產出網頁。
   - **GitHub Pages 自動部署**：透過 `.github/workflows/deploy-workshop.yml` 於 push 至 `feat/caf-26m-modular` 時自動校驗市集並部署上線。

---

## 二、驗證狀態

| 測試項目 | 狀態 | 說明 |
| :--- | :---: | :--- |
| Go 單元測試（WSL2） | ✅ | `caf26m/core`、`chaincode/vehicle`（`-mod=vendor`）、`mod-asset-audit`、`mod-hoyo-attestation` 全數通過 |
| 市集校驗（Node.js） | ✅ | `node caf26m/cli/validate-registry.mjs`（20/20 模組通過） |
| 三領域裝配與 `go build` | ✅ | `node --test caf26m/cli/test/assemble.test.mjs`（二手車 5 組織、資產稽核 3 組織、HoYo Hub 4 組織＋負向錯誤測試全數通過） |
| 本機啟動器 API 與前端預覽 | ✅ | `node --test caf26m/cli/test/launcher.test.mjs` 通過（含 `/instances/<name>/web/` 驗證） |
| GitHub Pages 上線 | ✅ | https://zsmkn.github.io/project_max/ 已成功部署 |
| 真實 Docker / Fabric 2.5.9 容器網路 E2E | ⏳ 待辦 | 下次開啟 WSL Docker 或 AWS EC2 後，可實測將組裝出之跨領域鏈碼部署上鏈 |

---

## 三、常用指令速查

```bash
# 啟動本機工作坊啟動器（Windows 可直接雙擊 caf26m/launch.bat）
node caf26m/cli/launcher.mjs

# 校驗所有模組 Schema、SHA-256 與命名空間
node caf26m/cli/validate-registry.mjs

# 執行裝配器與啟動器整合測試
node --test caf26m/cli/test/launcher.test.mjs caf26m/cli/test/assemble.test.mjs

# 手動組裝任一範例專案
node caf26m/cli/assemble.mjs --config caf26m/examples/hoyo-hub/consortium.yaml --out dist/hoyo-hub-consortium
```

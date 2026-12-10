// Package contract 實作 CAF-26M 通用高價資產存證與多方稽核示範模組（命名空間 AST:）。
package contract

import (
	"encoding/json"
	"fmt"
	"time"

	"caf26m/core/pkg/pqcledger"
	"github.com/hyperledger/fabric-contract-api-go/contractapi"
)

const (
	assetKeyPrefix       = "AST:"
	docTypeAsset         = "asset"
	chaincodeEventAsset  = "AssetAuditEvent"
)

// AssetRecord 儲存單一高價資產主檔與最新稽核紀錄（鍵：AST:{assetID}）。
type AssetRecord struct {
	DocType       string       `json:"docType"`
	AssetID       string       `json:"assetId"`
	Category      string       `json:"category"`
	SerialHash    string       `json:"serialHash"`
	CustodianHash string       `json:"custodianHash"`
	Status        string       `json:"status"`
	RegisteredBy  string       `json:"registeredBy"`
	CreatedAt     string       `json:"createdAt"`
	UpdatedAt     string       `json:"updatedAt"`
	AuditLogs     []AuditEntry `json:"auditLogs"`
}

// AuditEntry 代表一筆經 ML-DSA-65 授權簽章驗證通過的資產稽核紀錄。
type AuditEntry struct {
	TxID        string `json:"txId"`
	Timestamp   string `json:"timestamp"`
	AuditorOrg  string `json:"auditorOrg"`
	Result      string `json:"result"`
	Summary     string `json:"summary"`
}

// AssetAuditContract 實作通用高價資產登錄、稽核與查詢合約。
type AssetAuditContract struct {
	contractapi.Contract
}

// AssetAuditModule 實作 pqcledger.LedgerModule 外掛介面。
type AssetAuditModule struct{}

func NewAssetAuditModule() *AssetAuditModule { return &AssetAuditModule{} }
func (m *AssetAuditModule) ModuleID() string { return "mod-asset-audit" }
func (m *AssetAuditModule) KeyNamespaces() []string { return []string{assetKeyPrefix} }
func (m *AssetAuditModule) Contract() contractapi.ContractInterface {
	c := &AssetAuditContract{}
	c.Name = "AssetAuditContract"
	return c
}

var _ pqcledger.LedgerModule = (*AssetAuditModule)(nil)

// AssetKey 回傳資產狀態鍵（AST:{assetID}）。
func AssetKey(assetID string) string {
	return assetKeyPrefix + assetID
}

// AuditAuthorizationMessage 組出 LogAudit 需由保管者 ML-DSA-65 私鑰簽署的訊息。
func AuditAuthorizationMessage(assetID, result, summary string) []byte {
	return []byte(fmt.Sprintf("LogAudit|%s|%s|%s", assetID, result, summary))
}

// RegisterPQCKey 透傳至 core/pkg/pqcledger 登記或輪替 ML-DSA-65 公鑰。
func (c *AssetAuditContract) RegisterPQCKey(
	ctx contractapi.TransactionContextInterface,
	identity, publicKeyHex, proofSignatureHex string,
) error {
	return pqcledger.RegisterPQCKey(ctx, identity, publicKeyHex, proofSignatureHex)
}

// GetPQCKey 透傳至 core/pkg/pqcledger 查詢 ML-DSA-65 公鑰。
func (c *AssetAuditContract) GetPQCKey(
	ctx contractapi.TransactionContextInterface,
	identity string,
) (*pqcledger.PQCKey, error) {
	key, err := pqcledger.GetPQCKey(ctx, identity)
	if err != nil {
		return nil, err
	}
	if key == nil {
		return nil, fmt.Errorf("身分 %s 尚未登記 PQC 公鑰", identity)
	}
	return key, nil
}

// RegisterAsset 登錄高價資產主檔並設定主責＋見證狀態背書政策（SBE）。
func (c *AssetAuditContract) RegisterAsset(
	ctx contractapi.TransactionContextInterface,
	assetID, category, serialNumber, custodianHash, witnessMSP string,
) error {
	if assetID == "" || category == "" || serialNumber == "" || custodianHash == "" {
		return fmt.Errorf("assetID、category、serialNumber 與 custodianHash 皆為必填")
	}
	existing, err := ctx.GetStub().GetState(AssetKey(assetID))
	if err != nil {
		return fmt.Errorf("查詢資產 %s 失敗：%w", assetID, err)
	}
	if existing != nil {
		return fmt.Errorf("資產 %s 已存在", assetID)
	}
	ts, err := pqcledger.TxTimestamp(ctx)
	if err != nil {
		return err
	}
	callerMSP, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return fmt.Errorf("無法取得呼叫者組織身分：%w", err)
	}
	now := ts.Format(time.RFC3339)

	record := &AssetRecord{
		DocType:       docTypeAsset,
		AssetID:       assetID,
		Category:      category,
		SerialHash:    pqcledger.HashSHA256Hex(serialNumber),
		CustodianHash: custodianHash,
		Status:        "ACTIVE",
		RegisteredBy:  callerMSP,
		CreatedAt:     now,
		UpdatedAt:     now,
		AuditLogs:     []AuditEntry{},
	}
	data, err := json.Marshal(record)
	if err != nil {
		return fmt.Errorf("序列化資產失敗：%w", err)
	}
	key := AssetKey(assetID)
	if err := ctx.GetStub().PutState(key, data); err != nil {
		return fmt.Errorf("寫入資產失敗：%w", err)
	}
	if witnessMSP != "" {
		policy, err := pqcledger.RequiredWithWitness(callerMSP, witnessMSP)
		if err != nil {
			return err
		}
		if err := pqcledger.SetStateEndorsement(ctx, key, policy); err != nil {
			return err
		}
	}
	return pqcledger.SetJSONEvent(ctx, chaincodeEventAsset, map[string]interface{}{
		"action":    "REGISTER_ASSET",
		"assetId":   assetID,
		"category":  category,
		"org":       callerMSP,
		"timestamp": now,
	})
}

// LogAudit 新增一筆資產稽核紀錄，需通過保管者之 ML-DSA-65 授權簽章驗證。
func (c *AssetAuditContract) LogAudit(
	ctx contractapi.TransactionContextInterface,
	assetID, result, summary, custodianSignatureHex string,
) error {
	if assetID == "" || result == "" {
		return fmt.Errorf("assetID 與 result 皆為必填")
	}
	record, err := c.GetAsset(ctx, assetID)
	if err != nil {
		return err
	}
	msg := AuditAuthorizationMessage(assetID, result, summary)
	if err := pqcledger.VerifyAuthorization(ctx, record.CustodianHash, msg, custodianSignatureHex); err != nil {
		return fmt.Errorf("保管者 ML-DSA-65 授權驗證失敗：%w", err)
	}
	ts, err := pqcledger.TxTimestamp(ctx)
	if err != nil {
		return err
	}
	callerMSP, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return fmt.Errorf("無法取得呼叫者組織身分：%w", err)
	}
	now := ts.Format(time.RFC3339)

	record.AuditLogs = append(record.AuditLogs, AuditEntry{
		TxID:       ctx.GetStub().GetTxID(),
		Timestamp:  now,
		AuditorOrg: callerMSP,
		Result:     result,
		Summary:    summary,
	})
	record.UpdatedAt = now

	data, err := json.Marshal(record)
	if err != nil {
		return fmt.Errorf("序列化資產稽核失敗：%w", err)
	}
	if err := ctx.GetStub().PutState(AssetKey(assetID), data); err != nil {
		return fmt.Errorf("更新資產稽核失敗：%w", err)
	}
	return pqcledger.SetJSONEvent(ctx, chaincodeEventAsset, map[string]interface{}{
		"action":    "LOG_AUDIT",
		"assetId":   assetID,
		"result":    result,
		"org":       callerMSP,
		"timestamp": now,
	})
}

// GetAsset 查詢指定資產主檔與所有稽核紀錄。
func (c *AssetAuditContract) GetAsset(
	ctx contractapi.TransactionContextInterface,
	assetID string,
) (*AssetRecord, error) {
	if assetID == "" {
		return nil, fmt.Errorf("assetID 不可為空")
	}
	data, err := ctx.GetStub().GetState(AssetKey(assetID))
	if err != nil {
		return nil, fmt.Errorf("查詢資產 %s 失敗：%w", assetID, err)
	}
	if data == nil {
		return nil, fmt.Errorf("資產 %s 不存在", assetID)
	}
	var record AssetRecord
	if err := json.Unmarshal(data, &record); err != nil {
		return nil, fmt.Errorf("解析資產 %s 失敗：%w", assetID, err)
	}
	return &record, nil
}

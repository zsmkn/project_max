// Package contract 實作 HoYo Proxy Hub（絕區零／原神／崩壞：星穹鐵道）之鏈上戰績、
// 抽卡統計快照與 2D→2.5D 立繪原創雜湊存證模組（命名空間 HOYO:、GACHA:）。
package contract

import (
	"encoding/json"
	"fmt"
	"time"

	"caf26m/core/pkg/pqcledger"
	"github.com/hyperledger/fabric-contract-api-go/contractapi"
)

const (
	hoyoKeyPrefix       = "HOYO:"
	gachaKeyPrefix      = "GACHA:"
	docTypeHoyoRecord   = "hoyoRecord"
	chaincodeEventHoyo  = "HoyoAttestationEvent"
)

// HoyoRecord 儲存抽卡快照、裝備評分或 2.5D 立繪原創存證紀錄。
type HoyoRecord struct {
	DocType       string  `json:"docType"`
	RecordID      string  `json:"recordId"`
	RecordType    string  `json:"recordType"` // GACHA_SNAPSHOT | GEAR_SCORE | ARTWORK_25D
	Game          string  `json:"game"`       // zzz | genshin | hsr
	PlayerHash    string  `json:"playerHash"`
	PayloadHash   string  `json:"payloadHash"`
	ScoreOrMetric float64 `json:"scoreOrMetric"`
	Summary       string  `json:"summary"`
	SubmittingOrg string  `json:"submittingOrg"`
	TxID          string  `json:"txId"`
	Timestamp     string  `json:"timestamp"`
}

// HoyoAttestationContract 提供 HoYo Hub 跨節點存證與查詢函式。
type HoyoAttestationContract struct {
	contractapi.Contract
}

// HoyoAttestationModule 實作 pqcledger.LedgerModule 外掛介面。
type HoyoAttestationModule struct{}

func NewHoyoAttestationModule() *HoyoAttestationModule { return &HoyoAttestationModule{} }
func (m *HoyoAttestationModule) ModuleID() string      { return "mod-hoyo-attestation" }
func (m *HoyoAttestationModule) KeyNamespaces() []string {
	return []string{hoyoKeyPrefix, gachaKeyPrefix}
}
func (m *HoyoAttestationModule) Contract() contractapi.ContractInterface {
	c := &HoyoAttestationContract{}
	c.Name = "HoyoAttestationContract"
	return c
}

var _ pqcledger.LedgerModule = (*HoyoAttestationModule)(nil)

func GachaSnapshotKey(recordID string) string { return gachaKeyPrefix + recordID }
func HoyoRecordKey(recordID string) string    { return hoyoKeyPrefix + recordID }

// GearScoreAuthMessage 組出裝備評分上鏈時玩家須以 ML-DSA-65 私鑰簽署的防偽授權訊息。
func GearScoreAuthMessage(recordID, game, playerHash, payloadHash string, score float64) []byte {
	return []byte(fmt.Sprintf("AttestGearScore|%s|%s|%s|%s|%.2f", recordID, game, playerHash, payloadHash, score))
}

func (c *HoyoAttestationContract) RegisterPQCKey(
	ctx contractapi.TransactionContextInterface,
	identity, publicKeyHex, proofSignatureHex string,
) error {
	return pqcledger.RegisterPQCKey(ctx, identity, publicKeyHex, proofSignatureHex)
}

func (c *HoyoAttestationContract) GetPQCKey(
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

// AttestGachaSnapshot 將抽卡全服統計或保底紀錄快照雜湊上鏈，並以 SBE 要求見證節點背書。
func (c *HoyoAttestationContract) AttestGachaSnapshot(
	ctx contractapi.TransactionContextInterface,
	recordID, game, playerHash, snapshotDigest string,
	luckIndex float64,
	summary, witnessMSP string,
) error {
	if recordID == "" || game == "" || playerHash == "" || snapshotDigest == "" {
		return fmt.Errorf("recordID、game、playerHash 與 snapshotDigest 皆為必填")
	}
	return c.putRecord(ctx, GachaSnapshotKey(recordID), &HoyoRecord{
		DocType:       docTypeHoyoRecord,
		RecordID:      recordID,
		RecordType:    "GACHA_SNAPSHOT",
		Game:          game,
		PlayerHash:    playerHash,
		PayloadHash:   snapshotDigest,
		ScoreOrMetric: luckIndex,
		Summary:       summary,
	}, witnessMSP)
}

// AttestGearScore 將驅動盤／聖遺物／遺器評級上鏈存證，須通過玩家 ML-DSA-65 簽章驗證防造假。
func (c *HoyoAttestationContract) AttestGearScore(
	ctx contractapi.TransactionContextInterface,
	recordID, game, playerHash, gearDigest string,
	effectiveScore float64,
	summary, playerSignatureHex, witnessMSP string,
) error {
	if recordID == "" || game == "" || playerHash == "" || gearDigest == "" {
		return fmt.Errorf("recordID、game、playerHash 與 gearDigest 皆為必填")
	}
	msg := GearScoreAuthMessage(recordID, game, playerHash, gearDigest, effectiveScore)
	if err := pqcledger.VerifyAuthorization(ctx, playerHash, msg, playerSignatureHex); err != nil {
		return fmt.Errorf("玩家 ML-DSA-65 裝備評分授權驗證失敗：%w", err)
	}
	return c.putRecord(ctx, HoyoRecordKey(recordID), &HoyoRecord{
		DocType:       docTypeHoyoRecord,
		RecordID:      recordID,
		RecordType:    "GEAR_SCORE",
		Game:          game,
		PlayerHash:    playerHash,
		PayloadHash:   gearDigest,
		ScoreOrMetric: effectiveScore,
		Summary:       summary,
	}, witnessMSP)
}

// AttestArtwork 將 2D→2.5D 立繪與深度圖 SHA-256 雜湊上鏈，建立二創原創時間戳存證。
func (c *HoyoAttestationContract) AttestArtwork(
	ctx contractapi.TransactionContextInterface,
	recordID, game, creatorHash, depthMapHash, summary, witnessMSP string,
) error {
	if recordID == "" || game == "" || creatorHash == "" || depthMapHash == "" {
		return fmt.Errorf("recordID、game、creatorHash 與 depthMapHash 皆為必填")
	}
	return c.putRecord(ctx, HoyoRecordKey(recordID), &HoyoRecord{
		DocType:       docTypeHoyoRecord,
		RecordID:      recordID,
		RecordType:    "ARTWORK_25D",
		Game:          game,
		PlayerHash:    creatorHash,
		PayloadHash:   depthMapHash,
		ScoreOrMetric: 1,
		Summary:       summary,
	}, witnessMSP)
}

// GetRecord 依完整狀態鍵（GACHA:{id} 或 HOYO:{id}）查詢存證紀錄。
func (c *HoyoAttestationContract) GetRecord(
	ctx contractapi.TransactionContextInterface,
	stateKey string,
) (*HoyoRecord, error) {
	data, err := ctx.GetStub().GetState(stateKey)
	if err != nil {
		return nil, fmt.Errorf("查詢存證紀錄 %s 失敗：%w", stateKey, err)
	}
	if data == nil {
		return nil, fmt.Errorf("存證紀錄 %s 不存在", stateKey)
	}
	var rec HoyoRecord
	if err := json.Unmarshal(data, &rec); err != nil {
		return nil, fmt.Errorf("解析存證紀錄失敗：%w", err)
	}
	return &rec, nil
}

func (c *HoyoAttestationContract) putRecord(
	ctx contractapi.TransactionContextInterface,
	key string,
	rec *HoyoRecord,
	witnessMSP string,
) error {
	existing, err := ctx.GetStub().GetState(key)
	if err != nil {
		return fmt.Errorf("查詢既有鍵 %s 失敗：%w", key, err)
	}
	if existing != nil {
		return fmt.Errorf("存證鍵 %s 已存在，不可重複寫入", key)
	}
	ts, err := pqcledger.TxTimestamp(ctx)
	if err != nil {
		return err
	}
	callerMSP, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return fmt.Errorf("無法取得呼叫者組織身分：%w", err)
	}
	rec.SubmittingOrg = callerMSP
	rec.TxID = ctx.GetStub().GetTxID()
	rec.Timestamp = ts.Format(time.RFC3339)

	data, err := json.Marshal(rec)
	if err != nil {
		return fmt.Errorf("序列化 HoYo 存證失敗：%w", err)
	}
	if err := ctx.GetStub().PutState(key, data); err != nil {
		return fmt.Errorf("寫入 HoYo 存證失敗：%w", err)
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
	return pqcledger.SetJSONEvent(ctx, chaincodeEventHoyo, map[string]interface{}{
		"recordId":   rec.RecordID,
		"recordType": rec.RecordType,
		"game":       rec.Game,
		"org":        callerMSP,
		"timestamp":  rec.Timestamp,
	})
}

package pqcledger

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"time"

	"github.com/cloudflare/circl/sign/mldsa/mldsa65"
	"github.com/hyperledger/fabric-contract-api-go/contractapi"
)

// AlgorithmMLDSA65 為 NIST FIPS 204 ML-DSA-65（CRYSTALS-Dilithium 安全等級 3）演算法識別名稱。
const AlgorithmMLDSA65 = "ML-DSA-65"

// PQC 公鑰與稽核紀錄之世界狀態鍵前綴與 CouchDB 文件類型。
const (
	PQCKeyPrefix     = "PQC:"
	PQCKeyLogPrefix  = "PQCLOG:"
	DocTypePQCKey    = "pqcKey"
	DocTypePQCKeyLog = "pqcKeyLog"
)

// PQCKeyAction 公鑰變更的類型，記錄於 PQCKeyLog 稽核紀錄與 PQCKeyEvent 鏈上事件。
type PQCKeyAction string

const (
	PQCKeyActionRegister    PQCKeyAction = "REGISTER"
	PQCKeyActionRotate      PQCKeyAction = "ROTATE"
	PQCKeyActionForceRebind PQCKeyAction = "FORCE_REBIND"
)

// PQCKey 儲存某個身分登記的 ML-DSA-65 公鑰（PQC:{identity}）。
type PQCKey struct {
	DocType      string `json:"docType"`
	Identity     string `json:"identity"`
	Algorithm    string `json:"algorithm"`
	PublicKeyHex string `json:"publicKeyHex"`
	RegisteredAt string `json:"registeredAt"`
	Version      int    `json:"version"`
}

// PQCKeyLog 公鑰變更稽核紀錄（PQCLOG:{identity}:{txTimestamp}:{txId}）。
type PQCKeyLog struct {
	DocType       string       `json:"docType"`
	Identity      string       `json:"identity"`
	Action        PQCKeyAction `json:"action"`
	Version       int          `json:"version"`
	PublicKeyHash string       `json:"publicKeyHash"`
	SubmittingOrg string       `json:"submittingOrg"`
	Reason        string       `json:"reason,omitempty" metadata:",optional"`
	TxID          string       `json:"txId"`
	Timestamp     string       `json:"timestamp"`
}

// PQCKeyKey 回傳某身分登記的 ML-DSA-65 公鑰狀態鍵。
func PQCKeyKey(identity string) string {
	return PQCKeyPrefix + identity
}

// PQCKeyLogKey 回傳公鑰變更稽核紀錄狀態鍵，鍵序等同時間順序。
func PQCKeyLogKey(identity string, txTimestampNanos int64, txID string) string {
	return fmt.Sprintf("%s%s:%020d:%s", PQCKeyLogPrefix, identity, txTimestampNanos, txID)
}

// HashSHA256Hex 計算字串之 SHA-256 十六進位摘要。
func HashSHA256Hex(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}

// KeyRegistrationMessage 組出公鑰持有證明簽章訊息（首次登記與強制重綁共用）。
func KeyRegistrationMessage(identity, publicKeyHex string) []byte {
	return []byte(fmt.Sprintf("RegisterPQCKey|%s|%s", identity, publicKeyHex))
}

// KeyRotationMessage 組出換鑰時舊私鑰應簽署的授權訊息（含版本號防重放）。
func KeyRotationMessage(identity string, currentVersion int, newPublicKeyHex string) []byte {
	return []byte(fmt.Sprintf("RotatePQCKey|%s|%d|%s", identity, currentVersion, newPublicKeyHex))
}

// ParseMLDSA65PublicKey 將十六進位字串解析為 mldsa65 公鑰物件。
func ParseMLDSA65PublicKey(publicKeyHex string) (*mldsa65.PublicKey, error) {
	raw, err := hex.DecodeString(publicKeyHex)
	if err != nil {
		return nil, fmt.Errorf("無法解析十六進位編碼：%w", err)
	}
	if len(raw) != mldsa65.PublicKeySize {
		return nil, fmt.Errorf("公鑰長度應為 %d bytes，實際為 %d bytes", mldsa65.PublicKeySize, len(raw))
	}
	pub := new(mldsa65.PublicKey)
	if err := pub.UnmarshalBinary(raw); err != nil {
		return nil, fmt.Errorf("無法還原公鑰：%w", err)
	}
	return pub, nil
}

// VerifyMLDSA65Signature 以 pub 驗證 message 的十六進位簽章；失敗一律拒絕。
func VerifyMLDSA65Signature(pub *mldsa65.PublicKey, message []byte, signatureHex string) error {
	if signatureHex == "" {
		return fmt.Errorf("缺少授權簽章")
	}
	sig, err := hex.DecodeString(signatureHex)
	if err != nil {
		return fmt.Errorf("無法解析授權簽章編碼：%w", err)
	}
	if len(sig) != mldsa65.SignatureSize {
		return fmt.Errorf("授權簽章長度不正確")
	}
	if !mldsa65.Verify(pub, message, nil, sig) {
		return fmt.Errorf("授權簽章驗證失敗")
	}
	return nil
}

// GetPQCKey 查詢 identity 登記的公鑰；若未登記回傳 nil, nil。
func GetPQCKey(ctx contractapi.TransactionContextInterface, identity string) (*PQCKey, error) {
	data, err := ctx.GetStub().GetState(PQCKeyKey(identity))
	if err != nil {
		return nil, fmt.Errorf("查詢 PQC 公鑰失敗：%w", err)
	}
	if data == nil {
		return nil, nil
	}
	var key PQCKey
	if err := json.Unmarshal(data, &key); err != nil {
		return nil, fmt.Errorf("解析 PQC 公鑰失敗：%w", err)
	}
	if key.Version == 0 {
		key.Version = 1
	}
	return &key, nil
}

// VerifyAuthorization 查詢 identity 登記的 ML-DSA-65 公鑰並驗證授權簽章。
func VerifyAuthorization(
	ctx contractapi.TransactionContextInterface,
	identity string,
	message []byte,
	signatureHex string,
) error {
	key, err := GetPQCKey(ctx, identity)
	if err != nil {
		return err
	}
	if key == nil {
		return fmt.Errorf("身分 %s 尚未登記 PQC 公鑰，無法驗證授權簽章", identity)
	}
	pub, err := ParseMLDSA65PublicKey(key.PublicKeyHex)
	if err != nil {
		return fmt.Errorf("已登記的 PQC 公鑰格式錯誤：%w", err)
	}
	return VerifyMLDSA65Signature(pub, message, signatureHex)
}

// RegisterPQCKey 登記或輪替某身分的 ML-DSA-65 公鑰（首次登記驗持有證明、換鑰驗舊私鑰簽章）。
func RegisterPQCKey(
	ctx contractapi.TransactionContextInterface,
	identity string,
	publicKeyHex string,
	proofSignatureHex string,
) error {
	if identity == "" || publicKeyHex == "" {
		return fmt.Errorf("身分與公鑰皆為必填")
	}
	newPub, err := ParseMLDSA65PublicKey(publicKeyHex)
	if err != nil {
		return fmt.Errorf("Dilithium 公鑰格式錯誤：%w", err)
	}

	existing, err := GetPQCKey(ctx, identity)
	if err != nil {
		return err
	}
	if existing == nil {
		if err := VerifyMLDSA65Signature(newPub, KeyRegistrationMessage(identity, publicKeyHex), proofSignatureHex); err != nil {
			return fmt.Errorf("公鑰持有證明驗證失敗：%w", err)
		}
		return putPQCKey(ctx, identity, publicKeyHex, 1, PQCKeyActionRegister, "")
	}

	if existing.PublicKeyHex == publicKeyHex {
		return fmt.Errorf("新公鑰與目前登記的公鑰相同，無需換鑰")
	}
	oldPub, err := ParseMLDSA65PublicKey(existing.PublicKeyHex)
	if err != nil {
		return fmt.Errorf("已登記的 PQC 公鑰格式錯誤：%w", err)
	}
	if err := VerifyMLDSA65Signature(oldPub, KeyRotationMessage(identity, existing.Version, publicKeyHex), proofSignatureHex); err != nil {
		return fmt.Errorf("換鑰須由目前登記的私鑰簽章授權：%w", err)
	}
	return putPQCKey(ctx, identity, publicKeyHex, existing.Version+1, PQCKeyActionRotate, "")
}

// ForceRebindPQCKey 私鑰遺失時由指定治理組織（如監理站 REGMSP）強制重綁公鑰，
// 並要求新私鑰持有證明、寫入 PQCLOG 稽核紀錄與發出 PQCKeyEvent。
func ForceRebindPQCKey(
	ctx contractapi.TransactionContextInterface,
	authorityMSP string,
	identity string,
	publicKeyHex string,
	proofSignatureHex string,
	reason string,
) error {
	if err := RequireOrg(ctx, authorityMSP); err != nil {
		return err
	}
	if identity == "" || publicKeyHex == "" || reason == "" {
		return fmt.Errorf("身分、公鑰與重綁原因皆為必填")
	}
	newPub, err := ParseMLDSA65PublicKey(publicKeyHex)
	if err != nil {
		return fmt.Errorf("Dilithium 公鑰格式錯誤：%w", err)
	}
	existing, err := GetPQCKey(ctx, identity)
	if err != nil {
		return err
	}
	if existing == nil {
		return fmt.Errorf("身分 %s 尚未登記 PQC 公鑰，請改用一般登記流程", identity)
	}
	if err := VerifyMLDSA65Signature(newPub, KeyRegistrationMessage(identity, publicKeyHex), proofSignatureHex); err != nil {
		return fmt.Errorf("公鑰持有證明驗證失敗：%w", err)
	}
	return putPQCKey(ctx, identity, publicKeyHex, existing.Version+1, PQCKeyActionForceRebind, reason)
}

func putPQCKey(ctx contractapi.TransactionContextInterface, identity, publicKeyHex string, version int, action PQCKeyAction, reason string) error {
	ts, err := TxTimestamp(ctx)
	if err != nil {
		return err
	}
	clientMSPID, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return fmt.Errorf("無法取得呼叫者組織身分：%w", err)
	}
	now := ts.Format(time.RFC3339)
	txID := ctx.GetStub().GetTxID()

	key := &PQCKey{
		DocType:      DocTypePQCKey,
		Identity:     identity,
		Algorithm:    AlgorithmMLDSA65,
		PublicKeyHex: publicKeyHex,
		RegisteredAt: now,
		Version:      version,
	}
	data, err := json.Marshal(key)
	if err != nil {
		return fmt.Errorf("序列化 PQC 公鑰失敗：%w", err)
	}
	if err := ctx.GetStub().PutState(PQCKeyKey(identity), data); err != nil {
		return fmt.Errorf("寫入 PQC 公鑰失敗：%w", err)
	}

	logEntry := &PQCKeyLog{
		DocType:       DocTypePQCKeyLog,
		Identity:      identity,
		Action:        action,
		Version:       version,
		PublicKeyHash: HashSHA256Hex(publicKeyHex),
		SubmittingOrg: clientMSPID,
		Reason:        reason,
		TxID:          txID,
		Timestamp:     now,
	}
	logData, err := json.Marshal(logEntry)
	if err != nil {
		return fmt.Errorf("序列化 PQC 稽核紀錄失敗：%w", err)
	}
	if err := ctx.GetStub().PutState(PQCKeyLogKey(identity, ts.UnixNano(), txID), logData); err != nil {
		return fmt.Errorf("寫入 PQC 稽核紀錄失敗：%w", err)
	}
	return EmitPQCKeyEvent(ctx, logEntry)
}

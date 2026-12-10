package contract

import (
	"crypto/rand"
	"encoding/hex"
	"testing"
	"time"

	"caf26m/core/pkg/pqcledger"
	"github.com/cloudflare/circl/sign/mldsa/mldsa65"
	"github.com/golang/protobuf/ptypes/timestamp"
	"github.com/hyperledger/fabric-chaincode-go/pkg/cid"
	"github.com/hyperledger/fabric-chaincode-go/shim"
	"github.com/hyperledger/fabric-contract-api-go/contractapi"
	"github.com/stretchr/testify/require"
)

type memStub struct {
	shim.ChaincodeStubInterface
	state       map[string][]byte
	validations map[string][]byte
	lastEvent   string
	txID        string
	ts          time.Time
}

func newMemStub() *memStub {
	return &memStub{
		state:       map[string][]byte{},
		validations: map[string][]byte{},
		txID:        "tx-001",
		ts:          time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC),
	}
}

func (s *memStub) GetState(key string) ([]byte, error) { return s.state[key], nil }
func (s *memStub) PutState(key string, val []byte) error {
	s.state[key] = append([]byte(nil), val...)
	return nil
}
func (s *memStub) SetStateValidationParameter(key string, ep []byte) error {
	s.validations[key] = append([]byte(nil), ep...)
	return nil
}
func (s *memStub) SetEvent(name string, payload []byte) error {
	s.lastEvent = name
	return nil
}
func (s *memStub) GetTxID() string { return s.txID }
func (s *memStub) GetTxTimestamp() (*timestamp.Timestamp, error) {
	return &timestamp.Timestamp{Seconds: s.ts.Unix(), Nanos: int32(s.ts.Nanosecond())}, nil
}

type memCID struct {
	cid.ClientIdentity
	mspID string
}

func (c *memCID) GetMSPID() (string, error) { return c.mspID, nil }

type memCtx struct {
	contractapi.TransactionContextInterface
	stub *memStub
	id   *memCID
}

func (m *memCtx) GetStub() shim.ChaincodeStubInterface { return m.stub }
func (m *memCtx) GetClientIdentity() cid.ClientIdentity { return m.id }

func TestAssetAuditLifecycle(t *testing.T) {
	mod := NewAssetAuditModule()
	require.Equal(t, "mod-asset-audit", mod.ModuleID())
	require.Equal(t, []string{"AST:"}, mod.KeyNamespaces())

	cc, err := pqcledger.BuildChaincode(mod)
	require.NoError(t, err)
	require.NotNil(t, cc)

	c := &AssetAuditContract{}
	stub := newMemStub()
	ctx := &memCtx{stub: stub, id: &memCID{mspID: "AUTHMSP"}}

	// 1. 產生保管者 ML-DSA-65 金鑰對並登記
	pub, priv, err := mldsa65.GenerateKey(rand.Reader)
	require.NoError(t, err)
	pubBytes, err := pub.MarshalBinary()
	require.NoError(t, err)
	pubHex := hex.EncodeToString(pubBytes)

	regSig := make([]byte, mldsa65.SignatureSize)
	require.NoError(t, mldsa65.SignTo(priv, pqcledger.KeyRegistrationMessage("custodian-1", pubHex), nil, false, regSig))
	require.NoError(t, c.RegisterPQCKey(ctx, "custodian-1", pubHex, hex.EncodeToString(regSig)))

	// 2. 登錄醫療器材資產並設定 SBE 見證政策
	require.NoError(t, c.RegisterAsset(ctx, "MRI-2026-01", "MEDICAL_DEVICE", "SN-998877", "custodian-1", "AUDMSP"))
	require.NotEmpty(t, stub.validations["AST:MRI-2026-01"])
	require.Equal(t, chaincodeEventAsset, stub.lastEvent)

	// 3. 稽核機構以有效簽章寫入稽核紀錄
	ctx.id.mspID = "AUDMSP"
	stub.txID = "tx-002"
	auditMsg := AuditAuthorizationMessage("MRI-2026-01", "PASS", "年度校正合格")
	auditSig := make([]byte, mldsa65.SignatureSize)
	require.NoError(t, mldsa65.SignTo(priv, auditMsg, nil, false, auditSig))
	require.NoError(t, c.LogAudit(ctx, "MRI-2026-01", "PASS", "年度校正合格", hex.EncodeToString(auditSig)))

	// 4. 竄改摘要應遭 ML-DSA-65 驗章拒絕
	require.Error(t, c.LogAudit(ctx, "MRI-2026-01", "PASS", "竄改後的摘要", hex.EncodeToString(auditSig)))

	// 5. 查詢資產驗證稽核紀錄
	rec, err := c.GetAsset(ctx, "MRI-2026-01")
	require.NoError(t, err)
	require.Equal(t, "MRI-2026-01", rec.AssetID)
	require.Len(t, rec.AuditLogs, 1)
	require.Equal(t, "AUDMSP", rec.AuditLogs[0].AuditorOrg)
	require.Equal(t, "PASS", rec.AuditLogs[0].Result)
}

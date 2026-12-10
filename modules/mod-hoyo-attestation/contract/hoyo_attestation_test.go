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
		txID:        "tx-hoyo-1",
		ts:          time.Date(2026, 12, 11, 0, 45, 0, 0, time.UTC),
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

func TestHoyoAttestationLifecycle(t *testing.T) {
	mod := NewHoyoAttestationModule()
	require.Equal(t, "mod-hoyo-attestation", mod.ModuleID())
	require.Equal(t, []string{"HOYO:", "GACHA:"}, mod.KeyNamespaces())

	cc, err := pqcledger.BuildChaincode(mod)
	require.NoError(t, err)
	require.NotNil(t, cc)

	c := &HoyoAttestationContract{}
	stub := newMemStub()
	ctx := &memCtx{stub: stub, id: &memCID{mspID: "HUBMSP"}}

	// 1. 登記玩家 ML-DSA-65 公鑰
	pub, priv, err := mldsa65.GenerateKey(rand.Reader)
	require.NoError(t, err)
	pubBytes, err := pub.MarshalBinary()
	require.NoError(t, err)
	pubHex := hex.EncodeToString(pubBytes)

	regSig := make([]byte, mldsa65.SignatureSize)
	require.NoError(t, mldsa65.SignTo(priv, pqcledger.KeyRegistrationMessage("uid-zzz-1001", pubHex), nil, false, regSig))
	require.NoError(t, c.RegisterPQCKey(ctx, "uid-zzz-1001", pubHex, hex.EncodeToString(regSig)))

	// 2. 抽卡快照上鏈並設定 Discord Bot 見證背書
	require.NoError(t, c.AttestGachaSnapshot(ctx, "snap-001", "zzz", "uid-zzz-1001", "sha256-gacha-abc", 87.5, "絕區零 2.0 卡池全服統計", "BOTMSP"))
	require.NotEmpty(t, stub.validations["GACHA:snap-001"])

	// 3. 裝備評分上鏈（ML-DSA-65 簽章驗證）
	stub.txID = "tx-hoyo-2"
	gearMsg := GearScoreAuthMessage("gear-001", "zzz", "uid-zzz-1001", "sha256-disc-999", 94.2)
	gearSig := make([]byte, mldsa65.SignatureSize)
	require.NoError(t, mldsa65.SignTo(priv, gearMsg, nil, false, gearSig))
	require.NoError(t, c.AttestGearScore(ctx, "gear-001", "zzz", "uid-zzz-1001", "sha256-disc-999", 94.2, "星見雅 6 號位驅動盤 SSS", hex.EncodeToString(gearSig), "GUILDMSP"))

	// 竄改分數應遭拒絕
	require.Error(t, c.AttestGearScore(ctx, "gear-002", "zzz", "uid-zzz-1001", "sha256-disc-999", 99.9, "偽造分數", hex.EncodeToString(gearSig), "GUILDMSP"))

	// 4. 2.5D 立繪原創存證
	stub.txID = "tx-hoyo-3"
	require.NoError(t, c.AttestArtwork(ctx, "art-001", "hsr", "uid-zzz-1001", "sha256-depth-v2", "流螢 2.5D 視差立繪", "CREATORMSP"))

	rec, err := c.GetRecord(ctx, HoyoRecordKey("gear-001"))
	require.NoError(t, err)
	require.Equal(t, "GEAR_SCORE", rec.RecordType)
	require.Equal(t, 94.2, rec.ScoreOrMetric)
}

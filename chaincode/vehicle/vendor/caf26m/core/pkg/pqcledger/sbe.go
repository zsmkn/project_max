package pqcledger

import (
	"fmt"
	"strings"
	"time"

	// fabric-protos-go v0.3.0 產生的是舊版（APIv1）protobuf 型別，需搭配
	// github.com/golang/protobuf/proto（相容殼層）。
	"github.com/golang/protobuf/proto"
	"github.com/hyperledger/fabric-contract-api-go/contractapi"
	"github.com/hyperledger/fabric-protos-go/common"
	mspproto "github.com/hyperledger/fabric-protos-go/msp"
)

type policyBuilder struct {
	identities []*mspproto.MSPPrincipal
}

func (b *policyBuilder) signedBy(mspID string) (*common.SignaturePolicy, error) {
	roleBytes, err := proto.Marshal(&mspproto.MSPRole{
		MspIdentifier: mspID,
		Role:          mspproto.MSPRole_MEMBER,
	})
	if err != nil {
		return nil, err
	}
	idx := int32(len(b.identities))
	b.identities = append(b.identities, &mspproto.MSPPrincipal{
		PrincipalClassification: mspproto.MSPPrincipal_ROLE,
		Principal:               roleBytes,
	})
	return &common.SignaturePolicy{
		Type: &common.SignaturePolicy_SignedBy{SignedBy: idx},
	}, nil
}

func nOutOf(n int32, rules ...*common.SignaturePolicy) *common.SignaturePolicy {
	return &common.SignaturePolicy{
		Type: &common.SignaturePolicy_NOutOf_{
			NOutOf: &common.SignaturePolicy_NOutOf{N: n, Rules: rules},
		},
	}
}

func (b *policyBuilder) envelope(rule *common.SignaturePolicy) ([]byte, error) {
	envelope := &common.SignaturePolicyEnvelope{
		Version:    0,
		Rule:       rule,
		Identities: b.identities,
	}
	return proto.Marshal(envelope)
}

// AndPolicy 建立要求全部列出組織皆背書的 SignaturePolicyEnvelope 位元組（AND(...)）。
func AndPolicy(mspIDs ...string) ([]byte, error) {
	if len(mspIDs) == 0 {
		return nil, fmt.Errorf("AndPolicy 至少需要一個 MSP ID")
	}
	b := &policyBuilder{}
	rules := make([]*common.SignaturePolicy, 0, len(mspIDs))
	for _, id := range mspIDs {
		rule, err := b.signedBy(id)
		if err != nil {
			return nil, err
		}
		rules = append(rules, rule)
	}
	return b.envelope(nOutOf(int32(len(rules)), rules...))
}

// RequiredWithWitness 建立 AND(requiredMSP, OutOf(1, witnessMSPs...)) 狀態背書政策位元組，
// 實現「主責組織 + 至少一個見證組織背書」的差異化容錯治理模型。
func RequiredWithWitness(requiredMSP string, witnessMSPs ...string) ([]byte, error) {
	if requiredMSP == "" {
		return nil, fmt.Errorf("requiredMSP 不可為空")
	}
	if len(witnessMSPs) == 0 {
		return nil, fmt.Errorf("RequiredWithWitness 至少需要一個見證組織")
	}
	b := &policyBuilder{}
	requiredRule, err := b.signedBy(requiredMSP)
	if err != nil {
		return nil, err
	}
	witnessRules := make([]*common.SignaturePolicy, 0, len(witnessMSPs))
	for _, id := range witnessMSPs {
		rule, err := b.signedBy(id)
		if err != nil {
			return nil, err
		}
		witnessRules = append(witnessRules, rule)
	}
	rule := nOutOf(2, requiredRule, nOutOf(1, witnessRules...))
	return b.envelope(rule)
}

// SetStateEndorsement 將狀態背書政策套用至指定鍵。
func SetStateEndorsement(ctx contractapi.TransactionContextInterface, key string, policy []byte) error {
	if err := ctx.GetStub().SetStateValidationParameter(key, policy); err != nil {
		return fmt.Errorf("設定鍵 %s 狀態背書政策失敗：%w", key, err)
	}
	return nil
}

// RequireOrg 驗證呼叫者 MSP ID 是否屬於允許名單。
func RequireOrg(ctx contractapi.TransactionContextInterface, allowedMSPs ...string) error {
	mspID, err := ctx.GetClientIdentity().GetMSPID()
	if err != nil {
		return fmt.Errorf("無法取得呼叫者組織身分：%w", err)
	}
	for _, allowed := range allowedMSPs {
		if mspID == allowed {
			return nil
		}
	}
	return fmt.Errorf("組織 %s 無權執行此操作（僅允許：%s）", mspID, strings.Join(allowedMSPs, ", "))
}

// TxTimestamp 回傳具決定性的交易時間戳（取自 Fabric stub.GetTxTimestamp）。
func TxTimestamp(ctx contractapi.TransactionContextInterface) (time.Time, error) {
	ts, err := ctx.GetStub().GetTxTimestamp()
	if err != nil {
		return time.Time{}, fmt.Errorf("無法取得交易時間戳：%w", err)
	}
	return time.Unix(ts.GetSeconds(), int64(ts.GetNanos())).UTC(), nil
}

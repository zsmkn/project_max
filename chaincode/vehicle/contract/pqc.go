package contract

import (
	"fmt"

	"caf26m/core/pkg/pqcledger"
	"github.com/cloudflare/circl/sign/mldsa/mldsa65"
	"github.com/hyperledger/fabric-contract-api-go/contractapi"
)

const pqcAlgorithm = pqcledger.AlgorithmMLDSA65

// RegisterPQCKey 登記或輪替某身分的 ML-DSA-65 公鑰，委派至 core/pkg/pqcledger 共用安全底座。
func (c *VehicleContract) RegisterPQCKey(
	ctx contractapi.TransactionContextInterface,
	identity string,
	publicKeyHex string,
	proofSignatureHex string,
) error {
	return pqcledger.RegisterPQCKey(ctx, identity, publicKeyHex, proofSignatureHex)
}

// ForceRebindPQCKey 私鑰遺失時由監理站（REGMSP）強制重綁公鑰，委派至 core/pkg/pqcledger。
func (c *VehicleContract) ForceRebindPQCKey(
	ctx contractapi.TransactionContextInterface,
	identity string,
	publicKeyHex string,
	proofSignatureHex string,
	reason string,
) error {
	return pqcledger.ForceRebindPQCKey(ctx, mspREG, identity, publicKeyHex, proofSignatureHex, reason)
}

// GetPQCKey 回傳 identity 目前登記的公鑰。任何組織皆可查詢。
func (c *VehicleContract) GetPQCKey(ctx contractapi.TransactionContextInterface, identity string) (*PQCKey, error) {
	key, err := pqcledger.GetPQCKey(ctx, identity)
	if err != nil {
		return nil, err
	}
	if key == nil {
		return nil, fmt.Errorf("身分 %s 尚未登記 PQC 公鑰", identity)
	}
	return key, nil
}

func pqcKeyRegistrationMessage(identity, publicKeyHex string) []byte {
	return pqcledger.KeyRegistrationMessage(identity, publicKeyHex)
}

func pqcKeyRotationMessage(identity string, currentVersion int, newPublicKeyHex string) []byte {
	return pqcledger.KeyRotationMessage(identity, currentVersion, newPublicKeyHex)
}

func getPQCKey(ctx contractapi.TransactionContextInterface, identity string) (*PQCKey, error) {
	return pqcledger.GetPQCKey(ctx, identity)
}

func parseDilithiumPublicKey(publicKeyHex string) (*mldsa65.PublicKey, error) {
	return pqcledger.ParseMLDSA65PublicKey(publicKeyHex)
}

// maintenanceAuthorizationMessage 組出 AddMaintenance 車主授權簽章要簽署的訊息。
func maintenanceAuthorizationMessage(vin, serviceType string, mileage int, description string) []byte {
	return []byte(fmt.Sprintf("AddMaintenance|%s|%s|%d|%s", vin, serviceType, mileage, description))
}

func verifyDilithiumAuthorization(
	ctx contractapi.TransactionContextInterface,
	identity string,
	message []byte,
	signatureHex string,
) error {
	return pqcledger.VerifyAuthorization(ctx, identity, message, signatureHex)
}

func verifyDilithiumSignature(pub *mldsa65.PublicKey, message []byte, signatureHex string) error {
	return pqcledger.VerifyMLDSA65Signature(pub, message, signatureHex)
}

package pqcledger

import (
	"crypto/rand"
	"encoding/hex"
	"testing"

	"github.com/cloudflare/circl/sign/mldsa/mldsa65"
	"github.com/cloudflare/circl/sign/mldsa/mldsa87"
	"github.com/hyperledger/fabric-contract-api-go/contractapi"
	"github.com/stretchr/testify/require"
)

type stubContract struct {
	contractapi.Contract
}

func (s *stubContract) Ping(ctx contractapi.TransactionContextInterface) string {
	return "pong"
}

type stubModule struct {
	id         string
	namespaces []string
	contract   contractapi.ContractInterface
}

func (m *stubModule) ModuleID() string                      { return m.id }
func (m *stubModule) KeyNamespaces() []string               { return m.namespaces }
func (m *stubModule) Contract() contractapi.ContractInterface { return m.contract }

func TestMLDSA65ParseAndVerify(t *testing.T) {
	pub, priv, err := mldsa65.GenerateKey(rand.Reader)
	require.NoError(t, err)

	pubBytes, err := pub.MarshalBinary()
	require.NoError(t, err)
	pubHex := hex.EncodeToString(pubBytes)

	parsed, err := ParseMLDSA65PublicKey(pubHex)
	require.NoError(t, err)

	msg := KeyRegistrationMessage("owner-1", pubHex)
	sig := make([]byte, mldsa65.SignatureSize)
	require.NoError(t, mldsa65.SignTo(priv, msg, nil, false, sig))
	sigHex := hex.EncodeToString(sig)

	require.NoError(t, VerifyMLDSA65Signature(parsed, msg, sigHex))
	require.Error(t, VerifyMLDSA65Signature(parsed, []byte("tampered"), sigHex))
	require.Error(t, VerifyMLDSA65Signature(parsed, msg, ""))
}

func TestSBEPolicies(t *testing.T) {
	andBytes, err := AndPolicy("OEMMSP", "REGMSP")
	require.NoError(t, err)
	require.NotEmpty(t, andBytes)

	witBytes, err := RequiredWithWitness("SVCMSP", "REGMSP", "APPMSP")
	require.NoError(t, err)
	require.NotEmpty(t, witBytes)

	_, err = AndPolicy()
	require.Error(t, err)

	_, err = RequiredWithWitness("SVCMSP")
	require.Error(t, err)
}

func TestBuildChaincodeDetectsOverlap(t *testing.T) {
	c1 := &stubContract{}
	c1.Name = "ModA"
	c2 := &stubContract{}
	c2.Name = "ModB"

	cc, err := BuildChaincode(
		&stubModule{id: "mod-a", namespaces: []string{"VEH:", "EVT:"}, contract: c1},
		&stubModule{id: "mod-b", namespaces: []string{"AST:"}, contract: c2},
	)
	require.NoError(t, err)
	require.NotNil(t, cc)

	_, err = BuildChaincode(
		&stubModule{id: "mod-a", namespaces: []string{"VEH:"}, contract: c1},
		&stubModule{id: "mod-b", namespaces: []string{"VEH:SUB:"}, contract: c2},
	)
	require.Error(t, err)
	require.Contains(t, err.Error(), "鍵值命名空間衝突")
}

func TestMLDSA87AndExtendedGovernanceHelpers(t *testing.T) {
	pub, priv, err := mldsa87.GenerateKey(rand.Reader)
	require.NoError(t, err)
	pubBytes, err := pub.MarshalBinary()
	require.NoError(t, err)
	parsed, err := ParseMLDSA87PublicKey(hex.EncodeToString(pubBytes))
	require.NoError(t, err)

	msg := []byte("CAF-26M-Level5-Attestation")
	sig := make([]byte, mldsa87.SignatureSize)
	require.NoError(t, mldsa87.SignTo(priv, msg, nil, false, sig))
	require.NoError(t, VerifyMLDSA87Signature(parsed, msg, hex.EncodeToString(sig)))
	require.Error(t, VerifyMLDSA87Signature(parsed, []byte("tampered"), hex.EncodeToString(sig)))

	maj, err := MajorityPolicy("ORG1MSP", "ORG2MSP", "ORG3MSP")
	require.NoError(t, err)
	require.NotEmpty(t, maj)

	unanimous, err := UnanimousPolicy("ORG1MSP", "ORG2MSP")
	require.NoError(t, err)
	require.NotEmpty(t, unanimous)

	cmt := SaltedCommitment("A123456789", "salt-2026")
	require.True(t, VerifySaltedCommitment("A123456789", "salt-2026", cmt))
	require.False(t, VerifySaltedCommitment("B987654321", "salt-2026", cmt))
}

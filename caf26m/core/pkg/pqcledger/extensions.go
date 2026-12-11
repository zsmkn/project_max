package pqcledger

import (
	"crypto/subtle"
	"encoding/hex"
	"fmt"
	"math"

	"github.com/cloudflare/circl/sign/mldsa/mldsa87"
	"github.com/hyperledger/fabric-protos-go/common"
)

// AlgorithmMLDSA87 為 NIST FIPS 204 ML-DSA-87（安全等級 5）演算法識別名稱。
const AlgorithmMLDSA87 = "ML-DSA-87"

// ParseMLDSA87PublicKey 將十六進位字串解析為 ML-DSA-87（Level 5）公鑰物件。
func ParseMLDSA87PublicKey(publicKeyHex string) (*mldsa87.PublicKey, error) {
	raw, err := hex.DecodeString(publicKeyHex)
	if err != nil {
		return nil, fmt.Errorf("無法解析 ML-DSA-87 公鑰十六進位編碼：%w", err)
	}
	if len(raw) != mldsa87.PublicKeySize {
		return nil, fmt.Errorf("ML-DSA-87 公鑰長度應為 %d bytes，實際為 %d bytes", mldsa87.PublicKeySize, len(raw))
	}
	pub := new(mldsa87.PublicKey)
	if err := pub.UnmarshalBinary(raw); err != nil {
		return nil, fmt.Errorf("無法還原 ML-DSA-87 公鑰：%w", err)
	}
	return pub, nil
}

// VerifyMLDSA87Signature 以 ML-DSA-87 公鑰驗證十六進位簽章。
func VerifyMLDSA87Signature(pub *mldsa87.PublicKey, message []byte, signatureHex string) error {
	if signatureHex == "" {
		return fmt.Errorf("缺少 ML-DSA-87 授權簽章")
	}
	sig, err := hex.DecodeString(signatureHex)
	if err != nil {
		return fmt.Errorf("無法解析 ML-DSA-87 簽章編碼：%w", err)
	}
	if len(sig) != mldsa87.SignatureSize {
		return fmt.Errorf("ML-DSA-87 簽章長度不正確")
	}
	if !mldsa87.Verify(pub, message, nil, sig) {
		return fmt.Errorf("ML-DSA-87 簽章驗證失敗")
	}
	return nil
}

// MajorityPolicy 建立多數決背書政策（OutOf(floor(N/2)+1, mspIDs...)），對應 mod-gov-majority。
func MajorityPolicy(mspIDs ...string) ([]byte, error) {
	if len(mspIDs) == 0 {
		return nil, fmt.Errorf("MajorityPolicy 至少需要一個 MSP ID")
	}
	threshold := int32(math.Floor(float64(len(mspIDs))/2.0)) + 1
	return ThresholdPolicy(threshold, mspIDs...)
}

// UnanimousPolicy 建立全體一致同意背書政策（AND(all mspIDs...)），對應 mod-gov-unanimous。
func UnanimousPolicy(mspIDs ...string) ([]byte, error) {
	return AndPolicy(mspIDs...)
}

// ThresholdPolicy 建立任意 M-of-N 門檻背書政策（OutOf(threshold, mspIDs...)）。
func ThresholdPolicy(threshold int32, mspIDs ...string) ([]byte, error) {
	if len(mspIDs) == 0 {
		return nil, fmt.Errorf("ThresholdPolicy 至少需要一個 MSP ID")
	}
	if threshold < 1 || int(threshold) > len(mspIDs) {
		return nil, fmt.Errorf("門檻值 %d 超出組織數範圍 1..%d", threshold, len(mspIDs))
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
	return b.envelope(nOutOf(threshold, rules...))
}

// SaltedCommitment 產生加鹽 SHA-256 隱私承諾（對應 mod-zk-salted-commit）。
func SaltedCommitment(value, salt string) string {
	return HashSHA256Hex(salt + "|" + value)
}

// VerifySaltedCommitment 以常數時間比對驗證原像與鹽值是否符合鏈上承諾。
func VerifySaltedCommitment(value, salt, expectedCommitment string) bool {
	actual := SaltedCommitment(value, salt)
	return subtle.ConstantTimeCompare([]byte(actual), []byte(expectedCommitment)) == 1
}

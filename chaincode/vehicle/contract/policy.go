package contract

import "caf26m/core/pkg/pqcledger"

// 五個業務組織的 MSP ID，對應 network/scripts/orgs.sh 的 ORG_MSP。
const (
	mspREG = "REGMSP"
	mspOEM = "OEMMSP"
	mspSVC = "SVCMSP"
	mspINS = "INSMSP"
	mspAPP = "APPMSP"
)

// andPolicy 建立要求全部列出組織皆背書的政策位元組，委派至 core/pkg/pqcledger。
func andPolicy(mspIDs ...string) ([]byte, error) {
	return pqcledger.AndPolicy(mspIDs...)
}

// requiredWithWitness 建立 AND(requiredMSP, OutOf(1, witnessMSPs...)) 狀態背書政策位元組，
// 委派至 core/pkg/pqcledger。
func requiredWithWitness(requiredMSP string, witnessMSPs ...string) ([]byte, error) {
	return pqcledger.RequiredWithWitness(requiredMSP, witnessMSPs...)
}

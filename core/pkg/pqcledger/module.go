// Package pqcledger 提供 CAF-26M 聯盟鏈鏈碼之共用安全底座：
// ML-DSA-65 後量子簽章驗證、動態狀態背書（SBE）、鏈碼 JSON 事件封裝與外掛模組介面。
package pqcledger

import (
	"fmt"
	"strings"

	"github.com/hyperledger/fabric-contract-api-go/contractapi"
)

// LedgerModule 定義 CAF-26M 業務鏈碼模組之最小外掛契約。
type LedgerModule interface {
	// ModuleID 回傳與 module.json 一致之唯一識別碼。
	ModuleID() string
	// KeyNamespaces 回傳該模組保留之世界狀態鍵前綴（如 []string{"VEH:", "EVT:"}）。
	KeyNamespaces() []string
	// Contract 回傳可註冊至 contractapi.NewChaincode(...) 之智慧合約實例。
	Contract() contractapi.ContractInterface
}

// BuildChaincode 檢查所有註冊模組之識別碼與世界狀態鍵命名空間無重疊後，
// 組裝為單一 Hyperledger Fabric 多合約鏈碼實例。
func BuildChaincode(modules ...LedgerModule) (*contractapi.ContractChaincode, error) {
	if len(modules) == 0 {
		return nil, fmt.Errorf("至少需註冊一個 LedgerModule")
	}

	seenIDs := make(map[string]struct{}, len(modules))
	seenNamespaces := make(map[string]string)
	contracts := make([]contractapi.ContractInterface, 0, len(modules))

	for _, mod := range modules {
		if mod == nil {
			return nil, fmt.Errorf("不可註冊 nil LedgerModule")
		}
		id := mod.ModuleID()
		if id == "" {
			return nil, fmt.Errorf("模組 ModuleID 不可為空")
		}
		if _, dup := seenIDs[id]; dup {
			return nil, fmt.Errorf("偵測到重複的模組識別碼：%s", id)
		}
		seenIDs[id] = struct{}{}

		for _, ns := range mod.KeyNamespaces() {
			if ns == "" {
				return nil, fmt.Errorf("模組 %s 宣告了空白鍵值命名空間", id)
			}
			for existingNS, owner := range seenNamespaces {
				if existingNS == ns || strings.HasPrefix(existingNS, ns) || strings.HasPrefix(ns, existingNS) {
					return nil, fmt.Errorf("鍵值命名空間衝突：%s（%s）與 %s（%s）重疊", ns, id, existingNS, owner)
				}
			}
			seenNamespaces[ns] = id
		}

		c := mod.Contract()
		if c == nil {
			return nil, fmt.Errorf("模組 %s 的 Contract() 回傳 nil", id)
		}
		contracts = append(contracts, c)
	}

	return contractapi.NewChaincode(contracts...)
}

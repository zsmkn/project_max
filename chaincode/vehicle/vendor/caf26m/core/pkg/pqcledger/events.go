package pqcledger

import (
	"encoding/json"
	"fmt"

	"github.com/hyperledger/fabric-contract-api-go/contractapi"
)

// ChaincodeEventPQCKey 是公鑰登記、換鑰或強制重綁時發出的鏈上事件名稱。
const ChaincodeEventPQCKey = "PQCKeyEvent"

// SetJSONEvent 將 payload 序列化為 JSON 並設定為本次交易的鏈碼事件，
// 供 Gateway 監聽後透過 SSE 推播至前端角色介面。
func SetJSONEvent(ctx contractapi.TransactionContextInterface, name string, payload interface{}) error {
	data, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("序列化鏈碼事件 %s 失敗：%w", name, err)
	}
	if err := ctx.GetStub().SetEvent(name, data); err != nil {
		return fmt.Errorf("設定鏈碼事件 %s 失敗：%w", name, err)
	}
	return nil
}

// EmitPQCKeyEvent 發出 PQCKeyEvent 鏈上事件，讓身分持有者能即時得知公鑰變更或強制重綁。
func EmitPQCKeyEvent(ctx contractapi.TransactionContextInterface, logEntry *PQCKeyLog) error {
	return SetJSONEvent(ctx, ChaincodeEventPQCKey, logEntry)
}

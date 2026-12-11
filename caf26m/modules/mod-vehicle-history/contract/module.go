// Package contract 封裝既有二手車全生命週期履歷合約為 CAF-26M LedgerModule 外掛。
package contract

import (
	"caf26m/core/pkg/pqcledger"
	"github.com/hyperledger/fabric-contract-api-go/contractapi"
	vehiclecontract "vehiclenet.tw/chaincode/vehicle/contract"
)

// VehicleModule 實作 pqcledger.LedgerModule 介面，讓二手車履歷合約可由 caf26m 裝配器動態註冊。
type VehicleModule struct{}

// NewVehicleModule 建立 VehicleModule 實例。
func NewVehicleModule() *VehicleModule {
	return &VehicleModule{}
}

func (m *VehicleModule) ModuleID() string {
	return "mod-vehicle-history"
}

func (m *VehicleModule) KeyNamespaces() []string {
	return []string{"VEH:", "EVT:", "PART:", "CLAIM:"}
}

func (m *VehicleModule) Contract() contractapi.ContractInterface {
	c := &vehiclecontract.VehicleContract{}
	c.Name = "VehicleContract"
	return c
}

var _ pqcledger.LedgerModule = (*VehicleModule)(nil)

// 跨組織權限隔離與五埠 PQC TLS 驗證（plan_5gateways_aws.md §3.3）。
// 驗證重點：
//   1. 向 gw-svc（8443）呼叫非 SVC 寫入端點（InitVehicle／RecordClaim／ScrapVehicle），
//      全數回傳 403 Forbidden。
//   2. 五個獨立 Gateway 埠（8441–8445）皆只接受 X25519MLKEM768，拒絕傳統 prime256v1。
import { ORG_PORTS, assert, request } from './lib/gatewayClient.mjs';

export async function run() {
  const svcPort = ORG_PORTS.SVC;

  // 1. 跨組織寫入拒絕測試（gw-svc 不允許呼叫 OEM / INS / REG 的寫入端點）
  const forbiddenCases = [
    {
      name: 'InitVehicle on gw-svc',
      path: '/api/vehicles',
      body: {
        vin: 'ISO-TEST-VIN-001',
        engineSerial: 'ENG-ISO',
        transmissionSerial: 'TRN-ISO',
        manufactureYear: 2026,
        msrpAmount: 1000000,
        ownerHash: 'owner-iso',
      },
    },
    {
      name: 'RecordClaim on gw-svc',
      path: '/api/vehicles/ISO-TEST-VIN-001/claims',
      body: {
        claimId: 'CLM-ISO-001',
        incidentType: 'COLLISION',
        incidentAmount: 50000,
        incidentPart: 'FRONT_BUMPER',
      },
    },
    {
      name: 'ScrapVehicle on gw-svc',
      path: '/api/vehicles/ISO-TEST-VIN-001/scrap',
      body: { reason: '跨組織隔離測試' },
    },
  ];

  const statuses = {};
  for (const tc of forbiddenCases) {
    const res = await request('POST', tc.path, tc.body, { port: svcPort });
    assert(
      res.statusCode === 403,
      `${tc.name} 預期回傳 403 Forbidden，實際回傳 ${res.statusCode}：${JSON.stringify(res.body)}`,
    );
    statuses[tc.name] = res.statusCode;
  }

  // 2. 五個 Gateway 埠皆強制 PQC TLS 1.3（X25519MLKEM768 成功、prime256v1 失敗）
  const pqcVerifiedPorts = [];
  for (const [org, port] of Object.entries(ORG_PORTS)) {
    // 測試 X25519MLKEM768 握手（查詢不存在的 VIN 會回傳 502/404，代表 TLS 握手已成功）
    const pqcRes = await request('GET', '/api/vehicles/NONEXISTENT-PQC-CHECK/summary', undefined, {
      port,
      ecdhCurve: 'X25519MLKEM768',
    });
    assert(pqcRes.statusCode > 0, `${org} (${port}) X25519MLKEM768 連線失敗`);

    // 測試 prime256v1 必失敗
    let classicalRejected = false;
    try {
      await request('GET', '/api/vehicles/NONEXISTENT-PQC-CHECK/summary', undefined, {
        port,
        ecdhCurve: 'prime256v1',
      });
    } catch {
      classicalRejected = true;
    }
    assert(classicalRejected, `${org} (${port}) 應拒絕 prime256v1 傳統曲線握手`);
    pqcVerifiedPorts.push(`${org}:${port}`);
  }

  return { forbidden403: statuses, pqcVerifiedPorts };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run()
    .then((res) => console.log('✅ orgIsolation 測試通過：', res))
    .catch((err) => {
      console.error('❌ orgIsolation 測試失敗：', err);
      process.exit(1);
    });
}

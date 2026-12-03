import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ESM 模組沒有 __dirname，改用 import.meta.url 換算。
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 集中管理環境變數設定，避免各處拼路徑（CLAUDE.md 編程風格）。
function env(name: string, fallback: string): string {
  return process.env[name] ?? fallback;
}

const networkHome = path.resolve(__dirname, '../../network');

// 五個業務組織代號，對應 network/scripts/orgs.sh 的 PEER_ORG_CODES；
// Gateway 依角色（呼叫哪個鏈碼函式）決定要用哪個組織身分送出交易（階段 5）。
export const ORG_CODES = ['reg', 'oem', 'svc', 'ins', 'app'] as const;
export type OrgCode = (typeof ORG_CODES)[number];
export type GatewayOrgId = 'REG' | 'OEM' | 'SVC' | 'INS' | 'APP' | 'ALL';

const VALID_ORG_IDS: readonly GatewayOrgId[] = ['REG', 'OEM', 'SVC', 'INS', 'APP', 'ALL'];

function parseOrgId(): GatewayOrgId {
  const raw = env('ORG_ID', 'ALL').toUpperCase();
  if (!VALID_ORG_IDS.includes(raw as GatewayOrgId)) {
    throw new Error(`無效的 ORG_ID：${raw}（允許值：${VALID_ORG_IDS.join(', ')}）`);
  }
  return raw as GatewayOrgId;
}

export const GATEWAY_ORG_ID: GatewayOrgId = parseOrgId();

const ORG_HTTPS_PORT: Record<OrgCode, number> = {
  reg: 8441,
  oem: 8442,
  svc: 8443,
  ins: 8444,
  app: 8445,
};

const ORG_INTERNAL_HTTP_PORT: Record<OrgCode, number> = {
  reg: 8081,
  oem: 0,
  svc: 0,
  ins: 8084,
  app: 0,
};

export interface OrgFabricConfig {
  org: OrgCode;
  mspId: string;
  peerEndpoint: string;
  peerHostAlias: string;
  tlsCertPath: string;
  certDirPath: string;
  keyDirPath: string;
}

// 對應 network/scripts/orgs.sh 的 ORG_MSP／ORG_PEER_PORT。
const ORG_MSP_ID: Record<OrgCode, string> = {
  reg: 'REGMSP',
  oem: 'OEMMSP',
  svc: 'SVCMSP',
  ins: 'INSMSP',
  app: 'APPMSP',
};
const ORG_PEER_PORT: Record<OrgCode, number> = {
  reg: 7051,
  oem: 8051,
  svc: 9051,
  ins: 10051,
  app: 11051,
};

// 每個組織各自的 peer 連線設定，皆以 User1@{org}.vehiclenet.tw 身分連線
// （對應 network/organizations/peerOrganizations/{org}.vehiclenet.tw/users/User1@...，
// 五個組織皆有此身分，見 docs/stage5-gateway-web.md）。環境變數可用
// `FABRIC_<ORG>_*`（大寫組織代號）分別覆寫，未設定時使用以下依組織代號推導的預設值。
function orgFabricConfig(org: OrgCode): OrgFabricConfig {
  const domain = 'vehiclenet.tw';
  const orgHome = path.join(networkHome, `organizations/peerOrganizations/${org}.${domain}`);
  const envPrefix = `FABRIC_${org.toUpperCase()}_`;
  const isSingleOrg = GATEWAY_ORG_ID !== 'ALL' && GATEWAY_ORG_ID.toLowerCase() === org;
  const singleEnv = (singleName: string, prefixedName: string, fallback: string): string => {
    if (isSingleOrg && process.env[singleName] !== undefined) {
      return process.env[singleName]!;
    }
    return env(prefixedName, fallback);
  };
  return {
    org,
    mspId: singleEnv('MSP_ID', `${envPrefix}MSP_ID`, ORG_MSP_ID[org]),
    // peer0.{org} 同時提供 endorser 與 Fabric Gateway 服務（Fabric 2.4+ 內建）。
    peerEndpoint: singleEnv('PEER_ENDPOINT', `${envPrefix}PEER_ENDPOINT`, `localhost:${ORG_PEER_PORT[org]}`),
    peerHostAlias: singleEnv('PEER_HOST_ALIAS', `${envPrefix}PEER_HOST_ALIAS`, `peer0.${org}.${domain}`),
    tlsCertPath: singleEnv(
      'TLS_CERT_PATH',
      `${envPrefix}TLS_CERT_PATH`,
      path.join(orgHome, `tlsca/tlsca.${org}.${domain}-cert.pem`),
    ),
    certDirPath: singleEnv(
      'CERT_PATH',
      `${envPrefix}CERT_DIR`,
      path.join(orgHome, `users/User1@${org}.${domain}/msp/signcerts`),
    ),
    keyDirPath: singleEnv(
      'KEY_PATH',
      `${envPrefix}KEY_DIR`,
      path.join(orgHome, `users/User1@${org}.${domain}/msp/keystore`),
    ),
  };
}

export const orgConfigs: Record<OrgCode, OrgFabricConfig> = Object.fromEntries(
  ORG_CODES.map((org) => [org, orgFabricConfig(org)]),
) as Record<OrgCode, OrgFabricConfig>;

const defaultQueryOrgFallback: OrgCode =
  GATEWAY_ORG_ID === 'ALL' ? 'reg' : (GATEWAY_ORG_ID.toLowerCase() as OrgCode);

const defaultHttpsPort =
  GATEWAY_ORG_ID === 'ALL' ? 8443 : ORG_HTTPS_PORT[GATEWAY_ORG_ID.toLowerCase() as OrgCode];

const defaultInternalHttpPort =
  GATEWAY_ORG_ID === 'ALL' ? 8080 : ORG_INTERNAL_HTTP_PORT[GATEWAY_ORG_ID.toLowerCase() as OrgCode];

export const config = {
  orgId: GATEWAY_ORG_ID,
  fabric: {
    channelName: env('FABRIC_CHANNEL_NAME', 'vehiclechannel'),
    chaincodeName: env('FABRIC_CHAINCODE_NAME', 'vehicle'),
    // 單組織隔離模式下固定使用本組織身分查詢；ALL 模式預設用 REG。
    defaultQueryOrg: env('FABRIC_DEFAULT_QUERY_ORG', defaultQueryOrgFallback) as OrgCode,
  },
  wallet: {
    // PQC 金鑰錢包：PoC 階段私鑰存於 Gateway 本機（plan.md §7 #5，已定案的簡化）。
    // 目錄名稱 "wallet" 對應 .gitignore 的 **/wallet/ 規則，避免私鑰誤入版控。
    dir: env('PQC_WALLET_DIR', path.resolve(__dirname, '../wallet')),
  },
  server: {
    httpsPort: Number(process.env.HTTPS_PORT ?? env('GATEWAY_HTTPS_PORT', String(defaultHttpsPort))),
    // .pem 副檔名對應 .gitignore 的 *.pem 規則，確保自簽憑證／私鑰不會被提交。
    tlsCertPath: env('GATEWAY_TLS_CERT_PATH', path.resolve(__dirname, '../certs/gateway-cert.pem')),
    tlsKeyPath: env('GATEWAY_TLS_KEY_PATH', path.resolve(__dirname, '../certs/gateway-key.pem')),
    // 階段 6：EIR1／EIR2 模擬服務（mocks/）走的內部服務埠，見 server.ts 的說明——
    // 單組織隔離模式下僅 REG（8081）與 INS（8084）開啟；其餘三組織為 0（不開啟）。
    internalHttpPort: Number(
      process.env.INTERNAL_HTTP_PORT ?? env('GATEWAY_INTERNAL_HTTP_PORT', String(defaultInternalHttpPort)),
    ),
    internalHttpHost: env('GATEWAY_INTERNAL_HTTP_HOST', '127.0.0.1'),
    // plan_dApp.md D0：web/ 由 gw-reg（8441）或 ALL 模式同源提供（express.static）。
    webDir: env('GATEWAY_WEB_DIR', path.resolve(__dirname, '../../web')),
  },
};

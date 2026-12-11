#!/usr/bin/env node
/**
 * CAF-26M 聯盟裝配器 CLI（caf26m assemble）
 *
 * 用法：
 *   node cli/assemble.mjs --config examples/used-car/consortium.yaml --out dist/used-car-consortium
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYAML } from './lib/yaml.mjs';
import { REPO_ROOT } from './hash-module.mjs';
import { stripDepVersion } from './validate-registry.mjs';
import { generateConsortiumWeb } from './lib/web-generator.mjs';

function loadAllModules(repoRoot) {
  const registryPath = path.join(repoRoot, 'registry', 'registry.json');
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  const byId = new Map();
  for (const entry of registry.modules) {
    const modDir = path.join(repoRoot, entry.path);
    const manifestPath = path.join(modDir, 'module.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    byId.set(entry.id, { entry, manifest, modDir });
  }
  return { registry, byId };
}

export function validateConsortiumConfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== 'object') {
    return ['consortium.yaml 解析結果無效'];
  }
  if (cfg.framework !== 'CAF-26M') {
    errors.push(`framework 必須為 "CAF-26M"，實際為 "${cfg.framework}"`);
  }
  if (String(cfg.schemaVersion) !== '1.0') {
    errors.push(`schemaVersion 必須為 "1.0"，實際為 "${cfg.schemaVersion}"`);
  }
  if (!cfg.project?.name || !cfg.project?.channelName || !cfg.project?.domain) {
    errors.push('project.name、project.channelName 與 project.domain 皆為必填');
  }
  if (!Array.isArray(cfg.organizations) || cfg.organizations.length < 2) {
    errors.push('organizations 至少須設定 2 個聯盟組織');
  } else {
    const seenIds = new Set();
    const seenMsps = new Set();
    const seenPorts = new Map();

    const checkPort = (port, label) => {
      if (port === undefined || port === null) return;
      if (!Number.isInteger(port) || port < 1024 || port > 65535) {
        errors.push(`${label} 連接埠無效：${port}`);
        return;
      }
      if (seenPorts.has(port)) {
        errors.push(`連接埠衝突：${port} 同時指派給 ${seenPorts.get(port)} 與 ${label}`);
      } else {
        seenPorts.set(port, label);
      }
    };

    for (const org of cfg.organizations) {
      if (!org.id || !org.mspId || !org.roleSlot) {
        errors.push(`組織設定缺少 id / mspId / roleSlot：${JSON.stringify(org)}`);
        continue;
      }
      if (seenIds.has(org.id)) errors.push(`重複的組織 id：${org.id}`);
      seenIds.add(org.id);
      if (seenMsps.has(org.mspId)) errors.push(`重複的組織 mspId：${org.mspId}`);
      seenMsps.add(org.mspId);

      checkPort(org.peerPort, `${org.id}.peerPort`);
      checkPort(org.couchdbPort, `${org.id}.couchdbPort`);
      checkPort(org.httpsPort, `${org.id}.httpsPort`);
      checkPort(org.internalHttpPort, `${org.id}.internalHttpPort`);
    }
  }
  if (!Array.isArray(cfg.modules) || cfg.modules.length === 0) {
    errors.push('modules 至少須勾選 1 個模組');
  }
  return errors;
}

/**
 * 解析相依模組、執行拓樸排序、檢查衝突、鍵值命名空間重疊與必填角色槽位。
 */
export function resolveModules(cfg, moduleCatalog) {
  const overridesById = new Map();
  const requestedIds = [];
  for (const m of cfg.modules) {
    if (!moduleCatalog.has(m.id)) {
      throw new Error(`找不到模組 "${m.id}"，請確認其已註冊於 registry/registry.json`);
    }
    requestedIds.push(m.id);
    if (m.configOverrides) {
      overridesById.set(m.id, m.configOverrides);
    }
  }

  // 遞迴展開 requires 並進行拓樸排序（DFS post-order）
  const state = new Map(); // 0=unvisited, 1=visiting, 2=visited
  const ordered = [];

  function visit(modId, chain = []) {
    const st = state.get(modId) || 0;
    if (st === 2) return;
    if (st === 1) {
      throw new Error(`偵測到循環相依：${[...chain, modId].join(' -> ')}`);
    }
    const item = moduleCatalog.get(modId);
    if (!item) {
      throw new Error(`找不到相依模組 "${modId}"（由 ${chain[chain.length - 1] || 'consortium.yaml'} 參照）`);
    }
    state.set(modId, 1);
    for (const depSpec of item.manifest.requires || []) {
      const depId = stripDepVersion(depSpec);
      if (!depId) {
        throw new Error(`模組 ${modId} 的相依宣告格式錯誤：${depSpec}`);
      }
      visit(depId, [...chain, modId]);
    }
    state.set(modId, 2);
    ordered.push(item);
  }

  for (const id of requestedIds) {
    visit(id);
  }

  const enabledIds = new Set(ordered.map((x) => x.manifest.id));

  // 衝突檢查
  for (const { manifest } of ordered) {
    for (const conflictId of manifest.conflicts || []) {
      if (enabledIds.has(conflictId)) {
        throw new Error(`模組衝突：${manifest.id} 與 ${conflictId} 不可同時啟用`);
      }
    }
  }

  // 鍵值命名空間唯一性與無前綴重疊檢查
  const claimedNamespaces = [];
  for (const { manifest } of ordered) {
    for (const ns of manifest.keyNamespaces || []) {
      for (const prev of claimedNamespaces) {
        if (prev.ns === ns || prev.ns.startsWith(ns) || ns.startsWith(prev.ns)) {
          throw new Error(`鍵值命名空間重疊：${manifest.id} (${ns}) 與 ${prev.id} (${prev.ns})`);
        }
      }
      claimedNamespaces.push({ id: manifest.id, ns });
    }
  }

  // 必填角色槽位檢查
  const assignedSlots = new Set((cfg.organizations || []).map((o) => o.roleSlot));
  for (const { manifest } of ordered) {
    for (const role of manifest.roles || []) {
      if (role.required && !assignedSlots.has(role.slot)) {
        throw new Error(
          `缺少必填角色槽位：模組 ${manifest.id} 要求角色 "${role.slot}"（${role.label}，預設組織 ${role.defaultOrg}），但 organizations 中未指派`,
        );
      }
    }
  }

  return { ordered, overridesById, claimedNamespaces };
}

function toPosixRelative(fromDir, toDir) {
  let rel = path.relative(fromDir, toDir).replace(/\\/g, '/');
  if (!rel.startsWith('.')) rel = './' + rel;
  return rel;
}

function generateChaincodeMainGo(projectName, chaincodeModules) {
  const imports = chaincodeModules.map((item, idx) => {
    const alias = `mod${idx}`;
    const modPath = item.manifest.chaincode.goModule || `caf26m/modules/${item.manifest.id}`;
    return `\t${alias} "${modPath}/contract"`;
  });

  const instantiations = chaincodeModules.map((item, idx) => {
    const alias = `mod${idx}`;
    return `\t\t&${alias}.${item.manifest.chaincode.contractStruct}{},`;
  });

  return `// Code generated by CAF-26M Assembler (caf26m) for project "${projectName}". DO NOT EDIT.
package main

import (
\t"log"

\t"caf26m/core/pkg/pqcledger"
${imports.join('\n')}
)

func main() {
\tchaincode, err := pqcledger.BuildChaincode(
${instantiations.join('\n')}
\t)
\tif err != nil {
\t\tlog.Panicf("建立 CAF-26M 鏈碼（${projectName}）失敗：%v", err)
\t}
\tif err := chaincode.Start(); err != nil {
\t\tlog.Panicf("啟動 CAF-26M 鏈碼（${projectName}）失敗：%v", err)
\t}
}
`;
}

function generateChaincodeGoMod(projectName, chaincodeDir, repoRoot, chaincodeModules) {
  const coreRel = toPosixRelative(chaincodeDir, path.join(repoRoot, 'core'));
  const vehicleRel = toPosixRelative(chaincodeDir, path.join(repoRoot, '..', 'chaincode', 'vehicle'));

  const requires = ['\tcaf26m/core v0.0.0'];
  const replaces = [`\tcaf26m/core => ${coreRel}`];

  let needsVehicle = false;
  for (const item of chaincodeModules) {
    const modPath = item.manifest.chaincode.goModule || `caf26m/modules/${item.manifest.id}`;
    const modRel = toPosixRelative(chaincodeDir, item.modDir);
    requires.push(`\t${modPath} v0.0.0`);
    replaces.push(`\t${modPath} => ${modRel}`);
    if (item.manifest.id === 'mod-vehicle-history') {
      needsVehicle = true;
    }
  }
  if (needsVehicle) {
    replaces.push(`\tvehiclenet.tw/chaincode/vehicle => ${vehicleRel}`);
  }

  return `module caf26m/assembled/${projectName}

go 1.22.0

require (
${requires.join('\n')}
)

require (
\tgithub.com/cloudflare/circl v1.6.3 // indirect
\tgithub.com/davecgh/go-spew v1.1.1 // indirect
\tgithub.com/go-openapi/jsonpointer v0.20.0 // indirect
\tgithub.com/go-openapi/jsonreference v0.20.2 // indirect
\tgithub.com/go-openapi/spec v0.20.9 // indirect
\tgithub.com/go-openapi/swag v0.22.4 // indirect
\tgithub.com/gobuffalo/envy v1.10.2 // indirect
\tgithub.com/gobuffalo/packd v1.0.2 // indirect
\tgithub.com/gobuffalo/packr v1.30.1 // indirect
\tgithub.com/golang/protobuf v1.5.3 // indirect
\tgithub.com/hyperledger/fabric-chaincode-go v0.0.0-20230731094759-d626e9ab09b9 // indirect
\tgithub.com/hyperledger/fabric-contract-api-go v1.2.2 // indirect
\tgithub.com/hyperledger/fabric-protos-go v0.3.0 // indirect
\tgithub.com/joho/godotenv v1.5.1 // indirect
\tgithub.com/josharian/intern v1.0.0 // indirect
\tgithub.com/mailru/easyjson v0.7.7 // indirect
\tgithub.com/pmezard/go-difflib v1.0.0 // indirect
\tgithub.com/rogpeppe/go-internal v1.11.0 // indirect
\tgithub.com/xeipuuv/gojsonpointer v0.0.0-20190905194746-02993c407bfb // indirect
\tgithub.com/xeipuuv/gojsonreference v0.0.0-20180127040603-bd5ef7bd5415 // indirect
\tgithub.com/xeipuuv/gojsonschema v1.2.0 // indirect
\tgolang.org/x/mod v0.14.0 // indirect
\tgolang.org/x/net v0.17.0 // indirect
\tgolang.org/x/sys v0.28.0 // indirect
\tgolang.org/x/text v0.14.0 // indirect
\tgoogle.golang.org/genproto/googleapis/rpc v0.0.0-20231030173426-d783a09b4405 // indirect
\tgoogle.golang.org/grpc v1.59.0 // indirect
\tgoogle.golang.org/protobuf v1.31.0 // indirect
\tgopkg.in/yaml.v3 v3.0.1 // indirect${needsVehicle ? '\n\tvehiclenet.tw/chaincode/vehicle v0.0.0 // indirect' : ''}
)

replace (
${replaces.join('\n')}
)
`;
}

function generateOrgsEnv(cfg) {
  const codes = cfg.organizations.map((o) => o.id.toLowerCase());
  const mspEntries = cfg.organizations.map((o) => `[${o.id.toLowerCase()}]=${o.mspId}`).join(' ');
  const roleEntries = cfg.organizations.map((o) => `[${o.id.toLowerCase()}]=${o.roleSlot}`).join(' ');
  const peerPorts = cfg.organizations.map((o) => `[${o.id.toLowerCase()}]=${o.peerPort}`).join(' ');
  const couchPorts = cfg.organizations.map((o) => `[${o.id.toLowerCase()}]=${o.couchdbPort}`).join(' ');
  const httpsPorts = cfg.organizations.map((o) => `[${o.id.toLowerCase()}]=${o.httpsPort}`).join(' ');

  const ordererCount = cfg.fabric?.ordererNodes || 3;
  const orderers = Array.from({ length: ordererCount }, (_, i) => `orderer${i + 1}`);

  return `#!/usr/bin/env bash
# Auto-generated by CAF-26M Assembler for ${cfg.project.name}
PROJECT_NAME="${cfg.project.name}"
CHANNEL_NAME="${cfg.project.channelName}"
DOMAIN="${cfg.project.domain}"
FABRIC_VERSION="${cfg.fabric?.version || '2.5.9'}"
STATE_DATABASE="${cfg.fabric?.stateDatabase || 'couchdb'}"
PQC_TLS_GROUP="${cfg.security?.pqcTlsGroup || 'X25519MLKEM768'}"
ENFORCE_PQC_TLS="${cfg.security?.enforcePqcTls !== false ? 'true' : 'false'}"

PEER_ORG_CODES=(${codes.join(' ')})
declare -A ORG_MSP=( ${mspEntries} )
declare -A ORG_ROLE_SLOT=( ${roleEntries} )
declare -A ORG_PEER_PORT=( ${peerPorts} )
declare -A ORG_COUCHDB_PORT=( ${couchPorts} )
declare -A ORG_HTTPS_PORT=( ${httpsPorts} )

ORDERER_MSP="OrdererMSP"
ORDERER_NODES=(${orderers.join(' ')})
`;
}

function generateComposeGatewaysYaml(cfg, enabledIds = new Set()) {
  const netName = cfg.project.name.replace(/[^a-z0-9]/g, '') + 'net';
  const pqcGroup = cfg.security?.pqcTlsGroup || 'X25519MLKEM768';
  const enforcePqc = cfg.security?.enforcePqcTls !== false ? 'true' : 'false';
  const sigAlg = enabledIds.has('mod-pqc-mldsa87')
    ? 'ML-DSA-87'
    : enabledIds.has('mod-ecdsa-legacy-compat')
      ? 'ECDSA-P256'
      : 'ML-DSA-65';
  const extraEnvs = [];
  if (enabledIds.has('mod-mtls-strict-pinning')) extraEnvs.push('      - ENFORCE_MTLS_PINNING=true');
  if (enabledIds.has('mod-webhook-dispatcher')) extraEnvs.push('      - WEBHOOK_DISPATCHER_ENABLED=true');
  if (enabledIds.has('mod-gov-circuit-breaker')) extraEnvs.push('      - CIRCUIT_BREAKER_ENABLED=true');
  const extraEnvBlock = extraEnvs.length ? '\n' + extraEnvs.join('\n') : '';

  const services = cfg.organizations.map((org, idx) => {
    const code = org.id.toLowerCase();
    const internalPort = org.internalHttpPort || 0;
    const ports = [`      - "${org.httpsPort}:${org.httpsPort}"`];
    if (internalPort > 0) {
      ports.push(`      - "127.0.0.1:${internalPort}:${internalPort}"`);
    }
    const buildBlock = idx === 0
      ? `    build:
      context: ../../..
      dockerfile: gateway/Dockerfile\n`
      : '';

    return `  gw-${code}:
    container_name: gw-${code}
${buildBlock}    image: ${cfg.project.name}-gateway:local
    restart: unless-stopped
    environment:
      - ORG_ID=${org.id}
      - ROLE_SLOT=${org.roleSlot}
      - CHANNEL_NAME=${cfg.project.channelName}
      - HTTPS_PORT=${org.httpsPort}
      - INTERNAL_HTTP_PORT=${internalPort}
      - GATEWAY_TLS_ECDH_CURVE=${pqcGroup}
      - PQC_SIGNATURE_ALG=${sigAlg}
      - ENFORCE_PQC_TLS=${enforcePqc}${extraEnvBlock}
      - PEER_ENDPOINT=peer0.${code}.${cfg.project.domain}:${org.peerPort}
      - PEER_HOST_ALIAS=peer0.${code}.${cfg.project.domain}
      - MSP_ID=${org.mspId}
      - TLS_CERT_PATH=/certs/tlsca/tlsca.${code}.${cfg.project.domain}-cert.pem
      - CERT_PATH=/certs/users/User1@${code}.${cfg.project.domain}/msp/signcerts
      - KEY_PATH=/certs/users/User1@${code}.${cfg.project.domain}/msp/keystore
      - GATEWAY_TLS_CERT_PATH=/tls/gateway-cert.pem
      - GATEWAY_TLS_KEY_PATH=/tls/gateway-key.pem
      - PQC_WALLET_DIR=/tmp/wallet
    volumes:
      - ../network/organizations/peerOrganizations/${code}.${cfg.project.domain}:/certs:ro
      - ../gateway/certs:/tls:ro
    ports:
${ports.join('\n')}
    networks:
      - ${netName}`;
  });

  return `# Auto-generated by CAF-26M Assembler for ${cfg.project.name}
# 每個組織擁有獨立 Gateway 容器，以唯讀（:ro）隔離各組織專屬 MSP 憑證與私鑰，
# 並於邊界啟用 TLS 1.3 後量子混合金鑰交換（${pqcGroup}）。

networks:
  ${netName}:
    name: ${netName}
    external: true

services:
${services.join('\n\n')}
`;
}

function generateStartScript(cfg) {
  return `#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
source "\${SCRIPT_DIR}/network/orgs.env"

echo "=== CAF-26M 專案啟動檢查：\${PROJECT_NAME} ==="
echo "Channel: \${CHANNEL_NAME} | Domain: \${DOMAIN} | Fabric: \${FABRIC_VERSION}"
echo "PQC TLS Group: \${PQC_TLS_GROUP} (Enforced: \${ENFORCE_PQC_TLS})"
echo "Organizations (\${#PEER_ORG_CODES[@]}): \${PEER_ORG_CODES[*]}"

echo "[1/2] 驗證產出之鏈碼可正確編譯..."
(cd "\${SCRIPT_DIR}/chaincode" && go build ./...)
echo "✅ 鏈碼編譯成功。"

echo "[2/2] 如需啟動隔離 Gateway 容器，請於 Fabric 網路就緒後執行："
echo "  docker compose -f \${SCRIPT_DIR}/gateway/compose-gateways.yaml up -d"
`;
}

function generateReadme(cfg, ordered, claimedNamespaces) {
  const orgRows = cfg.organizations
    .map((o) => `| ${o.id} | ${o.mspId} | ${o.roleSlot} | ${o.peerPort} | ${o.couchdbPort} | ${o.httpsPort} | ${o.internalHttpPort || '-'} |`)
    .join('\n');

  const modRows = ordered
    .map(({ manifest }) => `| \`${manifest.id}\` | ${manifest.version} | ${manifest.category} | ${manifest.keyNamespaces.join(', ') || '-'} | ${manifest.name} |`)
    .join('\n');

  return `# ${cfg.project.name}（CAF-26M 自動組裝聯盟專案）

本目錄由 \`caf26m\` 裝配器依 \`consortium.yaml\` 自動生成。

## 專案參數

- **Channel**：\`${cfg.project.channelName}\`
- **Domain**：\`${cfg.project.domain}\`
- **Hyperledger Fabric**：\`${cfg.fabric?.version || '2.5.9'}\`（${cfg.fabric?.ordererNodes || 3} Raft Orderers / \`${cfg.fabric?.stateDatabase || 'couchdb'}\`）
- **邊界 PQC TLS**：\`${cfg.security?.pqcTlsGroup || 'X25519MLKEM768'}\`（強制啟用：\`${cfg.security?.enforcePqcTls !== false}\`）
- **保留鍵值命名空間**：${claimedNamespaces.map((n) => `\`${n.ns}\``).join(', ') || '(無)'}

## 聯盟組織拓樸（共 ${cfg.organizations.length} 個組織）

| Org ID | MSP ID | Role Slot | Peer Port | CouchDB Port | HTTPS Port | Internal HTTP |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: |
${orgRows}

## 已啟用模組（拓樸排序後）

| Module ID | Version | Category | Key Namespaces | 名稱 |
| :--- | :--- | :--- | :--- | :--- |
${modRows}

## 建置與啟動

\`\`\`bash
# 編譯組裝後的 Go 多合約鏈碼
cd chaincode && go build ./...

# 執行環境與編譯檢查腳本
bash start.sh
\`\`\`
`;
}

export function assembleConsortium({ configPath, outDir, repoRoot = REPO_ROOT, catalogOverride = null }) {
  const yamlText = fs.readFileSync(configPath, 'utf8');
  const cfg = parseYAML(yamlText);

  const cfgErrors = validateConsortiumConfig(cfg);
  if (cfgErrors.length > 0) {
    throw new Error(`consortium.yaml 校驗失敗：\n  - ${cfgErrors.join('\n  - ')}`);
  }

  const moduleCatalog = catalogOverride || loadAllModules(repoRoot).byId;
  const { ordered, overridesById, claimedNamespaces } = resolveModules(cfg, moduleCatalog);

  const chaincodeModules = ordered.filter((item) => item.manifest.chaincode);
  if (chaincodeModules.length === 0) {
    throw new Error('所選模組中沒有任何包含 Go 鏈碼的業務模組，無法產出可編譯的 chaincode/main.go');
  }

  const absOutDir = path.resolve(outDir);
  const chaincodeDir = path.join(absOutDir, 'chaincode');
  const networkDir = path.join(absOutDir, 'network');
  const gatewayDir = path.join(absOutDir, 'gateway');

  fs.mkdirSync(chaincodeDir, { recursive: true });
  fs.mkdirSync(networkDir, { recursive: true });
  fs.mkdirSync(gatewayDir, { recursive: true });

  // 1. 產出 chaincode/main.go, go.mod, go.sum
  fs.writeFileSync(
    path.join(chaincodeDir, 'main.go'),
    generateChaincodeMainGo(cfg.project.name, chaincodeModules),
    'utf8',
  );
  fs.writeFileSync(
    path.join(chaincodeDir, 'go.mod'),
    generateChaincodeGoMod(cfg.project.name, chaincodeDir, repoRoot, chaincodeModules),
    'utf8',
  );
  const baseGoSum = path.join(repoRoot, 'core', 'go.sum');
  if (fs.existsSync(baseGoSum)) {
    fs.copyFileSync(baseGoSum, path.join(chaincodeDir, 'go.sum'));
  }

  const enabledIds = new Set(ordered.map((x) => x.manifest.id));

  // 2. 產出 network/orgs.env 與 gateway/compose-gateways.yaml
  fs.writeFileSync(path.join(networkDir, 'orgs.env'), generateOrgsEnv(cfg), 'utf8');
  fs.writeFileSync(
    path.join(gatewayDir, 'compose-gateways.yaml'),
    generateComposeGatewaysYaml(cfg, enabledIds),
    'utf8',
  );

  // 2b. 依勾選的治理／整合模組產出真實設定檔
  const govPolicy = {
    endorsementMode: enabledIds.has('mod-gov-unanimous')
      ? 'unanimous'
      : enabledIds.has('mod-gov-majority')
        ? 'majority'
        : 'sbe-witness',
    circuitBreakerEnabled: enabledIds.has('mod-gov-circuit-breaker'),
    saltedCommitmentEnabled: enabledIds.has('mod-zk-salted-commit'),
  };
  fs.mkdirSync(path.join(absOutDir, 'config'), { recursive: true });
  fs.writeFileSync(
    path.join(absOutDir, 'config', 'governance_policy.json'),
    JSON.stringify(govPolicy, null, 2) + '\n',
    'utf8',
  );

  if (enabledIds.has('mod-webhook-dispatcher')) {
    fs.writeFileSync(
      path.join(absOutDir, 'config', 'webhook.json'),
      JSON.stringify({ enabled: true, hmacAlgorithm: 'sha256', retryBackoffMs: [1000, 3000, 10000], targets: [] }, null, 2) + '\n',
      'utf8',
    );
  }

  if (enabledIds.has('mod-prometheus-metrics')) {
    const targets = cfg.organizations.map((o) => `'gw-${o.id.toLowerCase()}:${o.httpsPort}'`).join(', ');
    const promYaml = `global:\n  scrape_interval: 15s\nscrape_configs:\n  - job_name: '${cfg.project.name}-gateways'\n    static_configs:\n      - targets: [${targets}]\n`;
    fs.mkdirSync(path.join(absOutDir, 'monitoring'), { recursive: true });
    fs.writeFileSync(path.join(absOutDir, 'monitoring', 'prometheus.yml'), promYaml, 'utf8');
  }

  // 2c. 產出抽象化聯盟鏈前端入口（dist/<project>/web/）
  generateConsortiumWeb({
    webDir: path.join(absOutDir, 'web'),
    cfg,
    ordered,
    claimedNamespaces,
  });

  // 3. 複製模組設定檔並套用 configOverrides
  for (const item of ordered) {
    const modId = item.manifest.id;
    const overrides = overridesById.get(modId);
    for (const cf of item.manifest.configFiles || []) {
      const srcPath = path.join(item.modDir, cf.path);
      if (!fs.existsSync(srcPath)) continue;
      const destPath = path.join(absOutDir, 'config', modId, path.basename(cf.path));
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      if (srcPath.endsWith('.json') && overrides && typeof overrides === 'object') {
        const baseObj = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
        const merged = { ...baseObj, ...overrides };
        fs.writeFileSync(destPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');
      } else {
        fs.copyFileSync(srcPath, destPath);
      }
    }
  }

  // 4. 產出 resolved manifest、README.md 與 start.sh
  fs.writeFileSync(
    path.join(absOutDir, 'consortium.resolved.json'),
    JSON.stringify(
      {
        project: cfg.project,
        fabric: cfg.fabric,
        security: cfg.security,
        organizations: cfg.organizations,
        resolvedModules: ordered.map((x) => ({
          id: x.manifest.id,
          version: x.manifest.version,
          category: x.manifest.category,
          keyNamespaces: x.manifest.keyNamespaces,
        })),
        claimedNamespaces,
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );
  fs.writeFileSync(
    path.join(absOutDir, 'README.md'),
    generateReadme(cfg, ordered, claimedNamespaces),
    'utf8',
  );
  fs.writeFileSync(path.join(absOutDir, 'start.sh'), generateStartScript(cfg), 'utf8');

  return {
    outDir: absOutDir,
    project: cfg.project,
    resolvedModules: ordered.map((x) => x.manifest.id),
    chaincodeModules: chaincodeModules.map((x) => x.manifest.id),
    claimedNamespaces,
  };
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config' && argv[i + 1]) {
      args.config = argv[++i];
    } else if (argv[i] === '--out' && argv[i + 1]) {
      args.out = argv[++i];
    } else if (argv[i] === '--help' || argv[i] === '-h') {
      args.help = true;
    }
  }
  return args;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help || !args.config || !args.out) {
    console.log('用法：node cli/assemble.mjs --config <consortium.yaml> --out <output-dir>');
    process.exit(args.help ? 0 : 1);
  }
  try {
    const res = assembleConsortium({
      configPath: path.resolve(args.config),
      outDir: path.resolve(args.out),
      repoRoot: REPO_ROOT,
    });
    console.log(`✅ CAF-26M 裝配完成：${res.project.name}`);
    console.log(`   輸出目錄：${res.outDir}`);
    console.log(`   解析模組（拓樸序）：${res.resolvedModules.join(' -> ')}`);
    console.log(`   註冊鏈碼模組：${res.chaincodeModules.join(', ')}`);
  } catch (err) {
    console.error(`❌ 裝配失敗：${err.message}`);
    process.exit(1);
  }
}

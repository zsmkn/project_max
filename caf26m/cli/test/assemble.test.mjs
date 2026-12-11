import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { assembleConsortium, resolveModules, validateConsortiumConfig } from '../assemble.mjs';
import { REPO_ROOT } from '../hash-module.mjs';

function toWslPath(winPath) {
  const normalized = path.resolve(winPath).replace(/\\/g, '/');
  return normalized.replace(/^([A-Za-z]):/, (_, drive) => `/mnt/${drive.toLowerCase()}`);
}

function runGoBuild(chaincodeDir) {
  try {
    execFileSync('go', ['build', './...'], { cwd: chaincodeDir, stdio: 'pipe' });
    return;
  } catch (err) {
    if (process.platform !== 'win32' || err.code !== 'ENOENT') {
      throw new Error(`go build 失敗：${err.stderr?.toString() || err.message}`);
    }
  }
  const wslDir = toWslPath(chaincodeDir);
  try {
    execFileSync('wsl', ['bash', '-c', `cd '${wslDir}' && /usr/local/go/bin/go build ./...`], {
      stdio: 'pipe',
    });
  } catch (err) {
    throw new Error(`WSL go build 失敗：${err.stderr?.toString() || err.message}`);
  }
}

test('測試 A：汽車履歷 5 組織設定裝配並通過 go build', () => {
  const outDir = path.join(REPO_ROOT, 'dist', 'test-used-car-consortium');
  fs.rmSync(outDir, { recursive: true, force: true });

  const result = assembleConsortium({
    configPath: path.join(REPO_ROOT, 'examples', 'used-car', 'consortium.yaml'),
    outDir,
    repoRoot: REPO_ROOT,
  });

  assert.equal(result.project.name, 'used-car-consortium');
  assert.deepEqual(result.chaincodeModules, ['mod-vehicle-history']);
  assert.ok(result.resolvedModules.includes('mod-pqc-auth'));
  assert.ok(result.resolvedModules.includes('mod-sbe-governance'));

  // 檢查產出檔案與憑證隔離、PQC TLS 設定
  const mainGo = fs.readFileSync(path.join(outDir, 'chaincode', 'main.go'), 'utf8');
  assert.match(mainGo, /VehicleModule/);
  assert.match(mainGo, /pqcledger\.BuildChaincode/);

  const compose = fs.readFileSync(path.join(outDir, 'gateway', 'compose-gateways.yaml'), 'utf8');
  assert.match(compose, /X25519MLKEM768/);
  assert.match(compose, /:\/certs:ro/);
  assert.match(compose, /127\.0\.0\.1:8081:8081/);
  assert.match(compose, /127\.0\.0\.1:8084:8084/);

  const orgsEnv = fs.readFileSync(path.join(outDir, 'network', 'orgs.env'), 'utf8');
  assert.match(orgsEnv, /PEER_ORG_CODES=\(reg oem svc ins app\)/);

  // 驗證 configOverrides 已套用
  const scoringCfg = JSON.parse(
    fs.readFileSync(path.join(outDir, 'config', 'mod-vehicle-history', 'scoring_config.json'), 'utf8'),
  );
  assert.equal(scoringCfg.mileageRollbackDeduction, 40);

  // 驗證抽象化產出的前端 HTML 入口
  const webHtml = fs.readFileSync(path.join(outDir, 'web', 'index.html'), 'utf8');
  assert.match(webHtml, /used-car-consortium/);
  assert.match(webHtml, /X25519MLKEM768/);

  // 實際編譯產出之鏈碼
  runGoBuild(path.join(outDir, 'chaincode'));
});

test('測試 B：3 組織通用資產稽核設定（mod-asset-audit）自動補齊相依並通過 go build', () => {
  const outDir = path.join(REPO_ROOT, 'dist', 'test-medical-asset-audit');
  fs.rmSync(outDir, { recursive: true, force: true });

  const result = assembleConsortium({
    configPath: path.join(REPO_ROOT, 'examples', 'asset-audit', 'consortium.yaml'),
    outDir,
    repoRoot: REPO_ROOT,
  });

  assert.equal(result.project.name, 'medical-asset-audit');
  assert.deepEqual(result.chaincodeModules, ['mod-asset-audit']);
  // examples/asset-audit/consortium.yaml 僅宣告 mod-asset-audit 與 mod-sse-events，
  // 裝配器須自動補齊 mod-pqc-auth 與 mod-sbe-governance 並置於 mod-asset-audit 之前。
  assert.ok(result.resolvedModules.indexOf('mod-pqc-auth') < result.resolvedModules.indexOf('mod-asset-audit'));
  assert.ok(result.resolvedModules.indexOf('mod-sbe-governance') < result.resolvedModules.indexOf('mod-asset-audit'));

  const mainGo = fs.readFileSync(path.join(outDir, 'chaincode', 'main.go'), 'utf8');
  assert.match(mainGo, /AssetAuditModule/);

  const orgsEnv = fs.readFileSync(path.join(outDir, 'network', 'orgs.env'), 'utf8');
  assert.match(orgsEnv, /PEER_ORG_CODES=\(auth cust aud\)/);

  // 實際編譯跨領域資產稽核鏈碼
  runGoBuild(path.join(outDir, 'chaincode'));
});

test('測試 B2：HoYo Hub 4 組織玩家戰績與 2.5D 二創存證裝配並通過 go build', () => {
  const outDir = path.join(REPO_ROOT, 'dist', 'test-hoyo-hub-consortium');
  fs.rmSync(outDir, { recursive: true, force: true });

  const result = assembleConsortium({
    configPath: path.join(REPO_ROOT, 'examples', 'hoyo-hub', 'consortium.yaml'),
    outDir,
    repoRoot: REPO_ROOT,
  });

  assert.equal(result.project.name, 'hoyo-hub-consortium');
  assert.deepEqual(result.chaincodeModules, ['mod-hoyo-attestation']);
  assert.ok(result.resolvedModules.includes('mod-pqc-auth'));
  assert.ok(result.resolvedModules.includes('mod-sbe-governance'));

  const mainGo = fs.readFileSync(path.join(outDir, 'chaincode', 'main.go'), 'utf8');
  assert.match(mainGo, /HoyoAttestationModule/);

  const orgsEnv = fs.readFileSync(path.join(outDir, 'network', 'orgs.env'), 'utf8');
  assert.match(orgsEnv, /PEER_ORG_CODES=\(hub bot guild creator\)/);

  runGoBuild(path.join(outDir, 'chaincode'));
});

test('測試 C：衝突模組、鍵值命名空間重疊、缺少必填角色與埠號衝突皆應正確報錯', () => {
  const baseCfg = {
    framework: 'CAF-26M',
    schemaVersion: '1.0',
    project: { name: 'err-case', channelName: 'errchan', domain: 'err.local' },
    fabric: { version: '2.5.9', ordererNodes: 3, batchTimeout: '2s', maxMessageCount: 10, stateDatabase: 'couchdb' },
    security: { pqcTlsGroup: 'X25519MLKEM768', enforcePqcTls: true, isolatedGateways: true },
    organizations: [
      { id: 'ORG1', mspId: 'ORG1MSP', roleSlot: 'authority', peerPort: 7051, couchdbPort: 5984, httpsPort: 8441 },
      { id: 'ORG2', mspId: 'ORG2MSP', roleSlot: 'auditor', peerPort: 8051, couchdbPort: 6984, httpsPort: 8442 },
    ],
    modules: [
      { id: 'mod-a', version: '1.0.0' },
      { id: 'mod-b', version: '1.0.0' },
    ],
  };

  // 1. 衝突模組偵測
  const conflictCatalog = new Map([
    ['mod-a', { manifest: { id: 'mod-a', version: '1.0.0', requires: [], conflicts: ['mod-b'], keyNamespaces: ['A:'], roles: [] }, modDir: os.tmpdir() }],
    ['mod-b', { manifest: { id: 'mod-b', version: '1.0.0', requires: [], conflicts: ['mod-a'], keyNamespaces: ['B:'], roles: [] }, modDir: os.tmpdir() }],
  ]);
  assert.throws(() => resolveModules(baseCfg, conflictCatalog), /模組衝突/);

  // 2. 鍵值命名空間重疊偵測
  const overlapCatalog = new Map([
    ['mod-a', { manifest: { id: 'mod-a', version: '1.0.0', requires: [], conflicts: [], keyNamespaces: ['AST:'], roles: [] }, modDir: os.tmpdir() }],
    ['mod-b', { manifest: { id: 'mod-b', version: '1.0.0', requires: [], conflicts: [], keyNamespaces: ['AST:SUB:'], roles: [] }, modDir: os.tmpdir() }],
  ]);
  assert.throws(() => resolveModules(baseCfg, overlapCatalog), /鍵值命名空間重疊/);

  // 3. 缺少相依模組偵測
  const missingDepCatalog = new Map([
    ['mod-a', { manifest: { id: 'mod-a', version: '1.0.0', requires: ['mod-ghost@^1.0.0'], conflicts: [], keyNamespaces: ['A:'], roles: [] }, modDir: os.tmpdir() }],
  ]);
  assert.throws(
    () => resolveModules({ ...baseCfg, modules: [{ id: 'mod-a', version: '1.0.0' }] }, missingDepCatalog),
    /找不到相依模組/,
  );

  // 4. 缺少必填角色槽位偵測
  const roleCatalog = new Map([
    ['mod-a', {
      manifest: {
        id: 'mod-a',
        version: '1.0.0',
        requires: [],
        conflicts: [],
        keyNamespaces: ['A:'],
        roles: [{ slot: 'custodian', label: '資產保管單位', required: true, defaultOrg: 'CUST' }],
      },
      modDir: os.tmpdir(),
    }],
  ]);
  assert.throws(
    () => resolveModules({ ...baseCfg, modules: [{ id: 'mod-a', version: '1.0.0' }] }, roleCatalog),
    /缺少必填角色槽位/,
  );

  // 5. 組織埠號衝突偵測
  const portConflictCfg = {
    ...baseCfg,
    organizations: [
      { id: 'ORG1', mspId: 'ORG1MSP', roleSlot: 'authority', peerPort: 7051, couchdbPort: 5984, httpsPort: 8441 },
      { id: 'ORG2', mspId: 'ORG2MSP', roleSlot: 'auditor', peerPort: 7051, couchdbPort: 6984, httpsPort: 8442 },
    ],
  };
  const errs = validateConsortiumConfig(portConflictCfg);
  assert.ok(errs.some((e) => e.includes('連接埠衝突')));
});

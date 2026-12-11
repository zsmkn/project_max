import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createLauncherServer } from '../launcher.mjs';
import { REPO_ROOT } from '../hash-module.mjs';

test('CAF-26M 本機啟動器（launcher.mjs）頁面與 API 冒煙測試', async () => {
  const server = createLauncherServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. 靜態頁面與市集 JSON
    const [rIdx, rGuide, rDev, rReg] = await Promise.all([
      fetch(`${base}/`),
      fetch(`${base}/guide.html`),
      fetch(`${base}/dev.html`),
      fetch(`${base}/registry/registry.json`),
    ]);
    assert.equal(rIdx.status, 200);
    assert.equal(rGuide.status, 200);
    assert.equal(rDev.status, 200);
    assert.equal(rReg.status, 200);

    const devHtml = await rDev.text();
    assert.match(devHtml, /LedgerModule/);
    const reg = await rReg.json();
    assert.equal(reg.modules.length, 20);

    // 2. 環境健檢 API
    const rHealth = await fetch(`${base}/api/health`);
    assert.equal(rHealth.status, 200);
    const health = await rHealth.json();
    assert.equal(health.mode, 'caf26m-local-launcher');
    assert.ok(health.env.node);

    // 3. 一鍵組裝與實例列表 API
    const yaml = fs.readFileSync(path.join(REPO_ROOT, 'examples', 'asset-audit', 'consortium.yaml'), 'utf8');
    const rAsm = await fetch(`${base}/api/assemble`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ yaml, runBuild: false }),
    });
    assert.equal(rAsm.status, 200);
    const asm = await rAsm.json();
    assert.equal(asm.ok, true);

    const rInst = await fetch(`${base}/api/instances`);
    const instData = await rInst.json();
    assert.ok(instData.instances.some((x) => x.name === 'medical-asset-audit'));

    // 4. 驗證抽象化產出之實例前端 HTML 預覽路由
    const rWeb = await fetch(`${base}/instances/medical-asset-audit/web/`);
    assert.equal(rWeb.status, 200);
    const webHtml = await rWeb.text();
    assert.match(webHtml, /medical-asset-audit/);
    assert.match(webHtml, /__CAF26M_SPEC__/);
  } finally {
    server.close();
  }
});

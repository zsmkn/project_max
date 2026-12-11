/**
 * CAF-26M 抽象化前端呈現產生器（Frontend HTML Abstraction Generator）
 *
 * 依 consortium.yaml 規格（組織、通道、加密協議、治理策略）與勾選的 UI / 業務模組，
 * 自動產出專屬可開箱預覽與串接 Gateway 的 dist/<project>/web/{index.html, styles.css, app.js}。
 */

import fs from 'node:fs';
import path from 'node:path';

function buildCss(isDark) {
  const vars = isDark
    ? `:root {
  --bg: #0f172a; --surface: #1e293b; --surface-muted: #0b1220; --border: #334155;
  --text: #f1f5f9; --muted: #94a3b8; --primary: #38bdf8; --primary-soft: rgba(56,189,248,0.16);
  --green: #34d399; --green-soft: rgba(52,211,153,0.16); --amber: #fbbf24;
  --shadow: 0 8px 24px rgba(0,0,0,0.35);
}`
    : `:root {
  --bg: #f6f7fb; --surface: #ffffff; --surface-muted: #f8fafc; --border: #e6e9f0;
  --text: #1e293b; --muted: #64748b; --primary: #5b63f6; --primary-soft: #eef0ff;
  --green: #0f766e; --green-soft: #e6f7f4; --amber: #b45309;
  --shadow: 0 4px 18px rgba(15,23,42,0.05);
}`;

  return `${vars}
* { box-sizing: border-box; }
body { margin: 0; font-family: "Inter", "Noto Sans TC", system-ui, sans-serif; background: var(--bg); color: var(--text); line-height: 1.55; }
.topbar { background: var(--surface); border-bottom: 1px solid var(--border); padding: 14px 24px; position: sticky; top: 0; z-index: 10; }
.topbar-inner { max-width: 1200px; margin: 0 auto; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.brand { display: flex; align-items: center; gap: 12px; }
.badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 0.75rem; font-weight: 600; background: var(--primary-soft); color: var(--primary); }
.badge-green { background: var(--green-soft); color: var(--green); }
h1 { margin: 0; font-size: 1.1rem; }
.sub { font-size: 0.8rem; color: var(--muted); margin: 2px 0 0; }
.tabs { display: flex; gap: 8px; flex-wrap: wrap; }
.tab-btn { border: 1px solid var(--border); background: var(--surface-muted); color: var(--text); padding: 7px 14px; border-radius: 999px; cursor: pointer; font-size: 0.84rem; font-weight: 600; }
.tab-btn.active { background: var(--primary); border-color: var(--primary); color: #fff; }
.container { max-width: 1200px; margin: 22px auto 48px; padding: 0 24px; display: flex; flex-direction: column; gap: 18px; }
.panel { background: var(--surface); border: 1px solid var(--border); border-radius: 16px; padding: 20px; box-shadow: var(--shadow); }
.panel h2 { margin: 0 0 12px; font-size: 1.02rem; }
.org-pills { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
.org-pill { border: 1px solid var(--border); background: var(--surface-muted); color: var(--text); padding: 7px 14px; border-radius: 10px; cursor: pointer; font-size: 0.84rem; font-weight: 600; }
.org-pill.active { border-color: var(--primary); background: var(--primary-soft); color: var(--primary); }
.grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; }
.card { background: var(--surface-muted); border: 1px solid var(--border); border-radius: 12px; padding: 14px; }
.card h3 { margin: 0 0 6px; font-size: 0.94rem; }
.meta { font-size: 0.8rem; color: var(--muted); }
label { display: flex; flex-direction: column; gap: 4px; font-size: 0.8rem; color: var(--muted); margin-bottom: 10px; }
input, select, textarea { padding: 8px 11px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface); color: var(--text); font-size: 0.86rem; font-family: inherit; }
.btn { background: var(--primary); color: #fff; border: none; border-radius: 10px; padding: 9px 16px; font-weight: 600; cursor: pointer; font-size: 0.86rem; }
.log-box { background: #0b1220; color: #e2e8f0; padding: 12px; border-radius: 10px; font-family: ui-monospace, Consolas, monospace; font-size: 0.78rem; max-height: 220px; overflow: auto; white-space: pre-wrap; }
.hidden { display: none; }
`;
}

export function generateConsortiumWeb({ webDir, cfg, ordered, claimedNamespaces }) {
  fs.mkdirSync(webDir, { recursive: true });

  const enabledIds = new Set(ordered.map((x) => x.manifest.id));
  const isDark = enabledIds.has('mod-ui-theme-dark') && !enabledIds.has('mod-ui-theme-soft');
  const hasPortal = enabledIds.has('mod-ui-org-portal') || (!enabledIds.has('mod-ui-audit-explorer') && !enabledIds.has('mod-ui-live-monitor'));
  const hasExplorer = enabledIds.has('mod-ui-audit-explorer');
  const hasMonitor = enabledIds.has('mod-ui-live-monitor');

  const domainModules = ordered
    .filter((x) => x.manifest.chaincode)
    .map((x) => ({
      id: x.manifest.id,
      name: x.manifest.name,
      contract: x.manifest.chaincode.contractStruct,
      functions: x.manifest.chaincode.functions || [],
      namespaces: x.manifest.keyNamespaces || [],
    }));

  const sigAlg = enabledIds.has('mod-pqc-mldsa87')
    ? 'ML-DSA-87 (NIST Level 5)'
    : enabledIds.has('mod-ecdsa-legacy-compat')
      ? 'ECDSA P-256'
      : 'ML-DSA-65 (FIPS 204)';

  const govMode = enabledIds.has('mod-gov-unanimous')
    ? 'All-Org Unanimous'
    : enabledIds.has('mod-gov-majority')
      ? 'Majority Quorum (>50%)'
      : 'State-Based Witness (SBE)';

  const spec = {
    project: cfg.project,
    fabric: cfg.fabric,
    security: { ...cfg.security, signatureAlgorithm: sigAlg, mtlsPinning: enabledIds.has('mod-mtls-strict-pinning') },
    governance: { mode: govMode, circuitBreaker: enabledIds.has('mod-gov-circuit-breaker') },
    organizations: cfg.organizations,
    domainModules,
    namespaces: claimedNamespaces.map((n) => n.ns),
    ui: { hasPortal, hasExplorer, hasMonitor, theme: isDark ? 'dark' : 'soft-minimal' },
  };

  const tabButtons = [];
  if (hasPortal) tabButtons.push(`<button class="tab-btn active" data-tab="portal">🏢 多組織操作台</button>`);
  if (hasExplorer) tabButtons.push(`<button class="tab-btn${!hasPortal ? ' active' : ''}" data-tab="explorer">🔍 公開查驗時間軸</button>`);
  if (hasMonitor) tabButtons.push(`<button class="tab-btn${!hasPortal && !hasExplorer ? ' active' : ''}" data-tab="monitor">📡 節點與 SSE 監控</button>`);

  const html = `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${cfg.project.name} | CAF-26M 自動生成聯盟鏈入口</title>
  <link rel="stylesheet" href="./styles.css" />
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <div class="brand">
        <span class="badge">CAF-26M Generated UI</span>
        <div>
          <h1>${cfg.project.name}</h1>
          <p class="sub">Channel: ${cfg.project.channelName} · Domain: ${cfg.project.domain} · ${sigAlg} · ${cfg.security?.pqcTlsGroup || 'X25519MLKEM768'}</p>
        </div>
      </div>
      <div class="tabs" id="mainTabs">${tabButtons.join('')}</div>
    </div>
  </header>

  <main class="container">
    <section class="panel">
      <div class="meta">
        <strong>安全協議：</strong>${sigAlg} / TLS ${cfg.security?.pqcTlsGroup || 'X25519MLKEM768'} &nbsp;|&nbsp;
        <strong>治理背書：</strong>${govMode} &nbsp;|&nbsp;
        <strong>聯盟組織數：</strong>${cfg.organizations.length} &nbsp;|&nbsp;
        <strong>命名空間：</strong>${spec.namespaces.join(' ') || '-'}
      </div>
    </section>

    <section id="tab-portal" class="panel${hasPortal ? '' : ' hidden'}">
      <h2>🏢 多組織角色切換與合約操作台</h2>
      <div id="orgPills" class="org-pills"></div>
      <div id="activeOrgInfo" class="card" style="margin-bottom:14px"></div>
      <div class="grid-2">
        <div class="card">
          <h3>呼叫智慧合約函式</h3>
          <label>選擇合約函式
            <select id="fnSelect"></select>
          </label>
          <label>交易參數（JSON 陣列）
            <textarea id="fnArgs" rows="3">["DEMO-001", "sample-payload"]</textarea>
          </label>
          <label>${sigAlg} 授權簽章（Hex，選填）
            <input id="pqcSig" type="text" placeholder="由瀏覽器錢包產生之簽章十六進位字串..." />
          </label>
          <button id="invokeBtn" class="btn" type="button">送出交易至目前組織 Gateway</button>
        </div>
        <div class="card">
          <h3>交易模擬 / Gateway 回應紀錄</h3>
          <pre id="txLog" class="log-box">就緒。請選擇上方組織身分並送出合約呼叫。</pre>
        </div>
      </div>
    </section>

    <section id="tab-explorer" class="panel${!hasPortal && hasExplorer ? '' : ' hidden'}">
      <h2>🔍 公開查驗與防偽履歷時間軸</h2>
      <div style="display:flex;gap:10px;margin-bottom:14px;flex-wrap:wrap">
        <input id="searchKeyInput" type="text" style="flex:1;min-width:220px" placeholder="輸入資產或紀錄編號（如 ${spec.namespaces[0] || 'ID:'}DEMO-001）..." />
        <button id="verifyBtn" class="btn" type="button">查驗鏈上紀錄與簽章</button>
      </div>
      <div id="explorerResult" class="card">
        <div class="meta">輸入任意編號可模擬對隔離 Gateway 查詢並顯示 ${sigAlg} 驗章與時間軸卡片。</div>
      </div>
    </section>

    <section id="tab-monitor" class="panel${!hasPortal && !hasExplorer && hasMonitor ? '' : ' hidden'}">
      <h2>📡 多組織節點拓樸與 SSE 即時事件監控</h2>
      <div id="topologyGrid" class="grid-2" style="margin-bottom:14px"></div>
      <div class="card">
        <h3>即時鏈上事件串流（SetEvent / SSE）</h3>
        <pre id="sseLog" class="log-box">[SSE] 準備就緒：啟動對應組織 Gateway 後可連線 /api/events 訂閱即時鏈上事件。</pre>
      </div>
    </section>
  </main>

  <script>window.__CAF26M_SPEC__ = ${JSON.stringify(spec, null, 2)};</script>
  <script src="./app.js"></script>
</body>
</html>
`;

  const appJs = `(() => {
  const spec = window.__CAF26M_SPEC__;
  let activeOrg = spec.organizations[0];

  // 分頁切換
  document.querySelectorAll('#mainTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#mainTabs .tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const target = btn.dataset.tab;
      ['portal', 'explorer', 'monitor'].forEach((t) => {
        const el = document.getElementById('tab-' + t);
        if (el) el.classList.toggle('hidden', t !== target);
      });
    });
  });

  // 渲染組織切換列
  const orgPills = document.getElementById('orgPills');
  const activeOrgInfo = document.getElementById('activeOrgInfo');
  function renderOrgs() {
    if (!orgPills) return;
    orgPills.innerHTML = '';
    spec.organizations.forEach((org) => {
      const b = document.createElement('button');
      b.className = 'org-pill' + (org.id === activeOrg.id ? ' active' : '');
      b.textContent = org.id + ' (' + org.roleSlot + ')';
      b.addEventListener('click', () => { activeOrg = org; renderOrgs(); });
      orgPills.appendChild(b);
    });
    if (activeOrgInfo && activeOrg) {
      activeOrgInfo.innerHTML =
        '<strong>目前操作身分：' + activeOrg.id + '（' + activeOrg.mspId + '）</strong>' +
        '<div class="meta">角色槽位：' + activeOrg.roleSlot +
        ' · Gateway HTTPS：https://localhost:' + activeOrg.httpsPort +
        ' · Peer Port：' + activeOrg.peerPort +
        ' · CouchDB：' + activeOrg.couchdbPort + '</div>';
    }
  }

  // 填充合約函式下拉
  const fnSelect = document.getElementById('fnSelect');
  if (fnSelect) {
    spec.domainModules.forEach((m) => {
      m.functions.forEach((fn) => {
        const opt = document.createElement('option');
        opt.value = m.contract + ':' + fn;
        opt.textContent = '[' + m.id + '] ' + fn;
        fnSelect.appendChild(opt);
      });
    });
  }

  // 送出合約交易（若本機 Gateway 未啟動則輸出標準請求預覽）
  const invokeBtn = document.getElementById('invokeBtn');
  const txLog = document.getElementById('txLog');
  if (invokeBtn) {
    invokeBtn.addEventListener('click', () => {
      const fn = fnSelect?.value || 'Unknown';
      const args = document.getElementById('fnArgs')?.value || '[]';
      const sig = document.getElementById('pqcSig')?.value || '(未填，離線預覽模式)';
      const ts = new Date().toISOString();
      const entry = '[' + ts + '] ORG=' + activeOrg.id + ' (' + activeOrg.mspId + ')\\n' +
        '  Endpoint : https://localhost:' + activeOrg.httpsPort + '/api/invoke\\n' +
        '  Function : ' + fn + '\\n' +
        '  Args     : ' + args + '\\n' +
        '  PQC Sig  : ' + sig + '\\n' +
        '  Policy   : ' + spec.governance.mode + '\\n';
      txLog.textContent = entry + '\\n' + txLog.textContent;
    });
  }

  // 公開查驗時間軸
  const verifyBtn = document.getElementById('verifyBtn');
  const explorerResult = document.getElementById('explorerResult');
  if (verifyBtn) {
    verifyBtn.addEventListener('click', () => {
      const key = document.getElementById('searchKeyInput')?.value.trim() || (spec.namespaces[0] || 'KEY:') + 'DEMO-001';
      explorerResult.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">' +
        '<strong>查詢鍵：' + key + '</strong>' +
        '<span class="badge badge-green">✓ ' + spec.security.signatureAlgorithm + ' 驗章就緒</span></div>' +
        '<div class="meta">已綁定通道：' + spec.project.channelName + ' · 治理背書：' + spec.governance.mode + ' · 共 ' + spec.organizations.length + ' 個組織節點可獨立複核。</div>';
    });
  }

  // 節點拓樸卡片
  const topoGrid = document.getElementById('topologyGrid');
  if (topoGrid) {
    topoGrid.innerHTML = spec.organizations.map((o) =>
      '<div class="card"><h3>' + o.id + ' · ' + o.mspId + '</h3>' +
      '<div class="meta">Role Slot: ' + o.roleSlot + '<br/>' +
      'Peer: :' + o.peerPort + ' · CouchDB: :' + o.couchdbPort + '<br/>' +
      'Isolated Gateway HTTPS: :' + o.httpsPort + (o.internalHttpPort ? ' · Loopback: 127.0.0.1:' + o.internalHttpPort : '') +
      '</div></div>'
    ).join('');
  }

  renderOrgs();
})();
`;

  fs.writeFileSync(path.join(webDir, 'index.html'), html, 'utf8');
  fs.writeFileSync(path.join(webDir, 'styles.css'), buildCss(isDark), 'utf8');
  fs.writeFileSync(path.join(webDir, 'app.js'), appJs, 'utf8');
}

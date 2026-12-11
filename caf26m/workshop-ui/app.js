/**
 * CAF-26M 靜態模組工作坊前端邏輯（零後端依賴，可直接部署於 GitHub Pages）
 */

const PRESETS = {
  usedCar: {
    project: {
      name: 'used-car-consortium',
      channelName: 'vehiclechannel',
      domain: 'vehiclenet.tw',
      pqcTlsGroup: 'X25519MLKEM768',
    },
    modules: ['mod-pqc-auth', 'mod-sbe-governance', 'mod-sse-events', 'mod-vehicle-history', 'mod-ui-org-portal', 'mod-ui-audit-explorer', 'mod-ui-live-monitor', 'mod-ui-theme-soft'],
    organizations: [
      { id: 'REG', mspId: 'REGMSP', roleSlot: 'regulator', peerPort: 7051, couchdbPort: 5984, httpsPort: 8441, internalHttpPort: 8081 },
      { id: 'OEM', mspId: 'OEMMSP', roleSlot: 'manufacturer', peerPort: 8051, couchdbPort: 6984, httpsPort: 8442, internalHttpPort: '' },
      { id: 'SVC', mspId: 'SVCMSP', roleSlot: 'service', peerPort: 9051, couchdbPort: 7984, httpsPort: 8443, internalHttpPort: '' },
      { id: 'INS', mspId: 'INSMSP', roleSlot: 'insurer', peerPort: 10051, couchdbPort: 8984, httpsPort: 8444, internalHttpPort: 8084 },
      { id: 'APP', mspId: 'APPMSP', roleSlot: 'appraiser', peerPort: 11051, couchdbPort: 9984, httpsPort: 8445, internalHttpPort: '' },
    ],
  },
  assetAudit: {
    project: {
      name: 'medical-asset-audit',
      channelName: 'assetchannel',
      domain: 'assetnet.tw',
      pqcTlsGroup: 'X25519MLKEM768',
    },
    modules: ['mod-pqc-auth', 'mod-sbe-governance', 'mod-sse-events', 'mod-asset-audit', 'mod-ui-org-portal', 'mod-ui-audit-explorer', 'mod-ui-theme-soft'],
    organizations: [
      { id: 'AUTH', mspId: 'AUTHMSP', roleSlot: 'authority', peerPort: 7051, couchdbPort: 5984, httpsPort: 8441, internalHttpPort: 8081 },
      { id: 'CUST', mspId: 'CUSTMSP', roleSlot: 'custodian', peerPort: 8051, couchdbPort: 6984, httpsPort: 8442, internalHttpPort: '' },
      { id: 'AUD', mspId: 'AUDMSP', roleSlot: 'auditor', peerPort: 9051, couchdbPort: 7984, httpsPort: 8443, internalHttpPort: '' },
    ],
  },
  hoyoHub: {
    project: {
      name: 'hoyo-hub-consortium',
      channelName: 'hoyochannel',
      domain: 'hoyohub.tw',
      pqcTlsGroup: 'X25519MLKEM768',
    },
    modules: ['mod-pqc-auth', 'mod-sbe-governance', 'mod-sse-events', 'mod-hoyo-attestation', 'mod-ui-org-portal', 'mod-ui-live-monitor', 'mod-ui-theme-dark'],
    organizations: [
      { id: 'HUB', mspId: 'HUBMSP', roleSlot: 'portal', peerPort: 7051, couchdbPort: 5984, httpsPort: 8441, internalHttpPort: 8081 },
      { id: 'BOT', mspId: 'BOTMSP', roleSlot: 'discord_bot', peerPort: 8051, couchdbPort: 6984, httpsPort: 8442, internalHttpPort: 8082 },
      { id: 'GUILD', mspId: 'GUILDMSP', roleSlot: 'community', peerPort: 9051, couchdbPort: 7984, httpsPort: 8443, internalHttpPort: '' },
      { id: 'CREATOR', mspId: 'CREATORMSP', roleSlot: 'gallery', peerPort: 10051, couchdbPort: 8984, httpsPort: 8444, internalHttpPort: '' },
    ],
  },
  custom: {
    project: {
      name: 'my-custom-consortium',
      channelName: 'mainchannel',
      domain: 'myconsortium.local',
      pqcTlsGroup: 'X25519MLKEM768',
    },
    modules: [],
    organizations: [
      { id: 'ORG1', mspId: 'ORG1MSP', roleSlot: 'authority', peerPort: 7051, couchdbPort: 5984, httpsPort: 8441, internalHttpPort: 8081 },
      { id: 'ORG2', mspId: 'ORG2MSP', roleSlot: 'member', peerPort: 8051, couchdbPort: 6984, httpsPort: 8442, internalHttpPort: '' },
    ],
  },
};

const CATEGORY_LABELS = {
  security: '密碼安全',
  governance: '治理背書',
  domain: '業務領域',
  integration: '外部整合',
  ui: '前端介面',
};

const state = {
  registry: null,
  modulesById: new Map(),
  selectedIds: new Set(),
  activeCategory: 'all',
  searchQuery: '',
  organizations: [],
};

const els = {
  registryMeta: document.getElementById('registryMeta'),
  searchInput: document.getElementById('searchInput'),
  categoryTabs: document.getElementById('categoryTabs'),
  catalogAlert: document.getElementById('catalogAlert'),
  moduleGrid: document.getElementById('moduleGrid'),
  presetUsedCar: document.getElementById('presetUsedCar'),
  presetAssetAudit: document.getElementById('presetAssetAudit'),
  presetHoyoHub: document.getElementById('presetHoyoHub'),
  presetCustom: document.getElementById('presetCustom'),
  clearModulesBtn: document.getElementById('clearModulesBtn'),
  launcherBanner: document.getElementById('launcherBanner'),
  envChecks: document.getElementById('envChecks'),
  refreshLauncherBtn: document.getElementById('refreshLauncherBtn'),
  localAssembleBtn: document.getElementById('localAssembleBtn'),
  launcherLogWrap: document.getElementById('launcherLogWrap'),
  launcherLog: document.getElementById('launcherLog'),
  instancesPanel: document.getElementById('instancesPanel'),
  instancesList: document.getElementById('instancesList'),
  refreshInstancesBtn: document.getElementById('refreshInstancesBtn'),
  projectName: document.getElementById('projectName'),
  channelName: document.getElementById('channelName'),
  projectDomain: document.getElementById('projectDomain'),
  pqcTlsGroup: document.getElementById('pqcTlsGroup'),
  selectedCount: document.getElementById('selectedCount'),
  namespaceSummary: document.getElementById('namespaceSummary'),
  selectedList: document.getElementById('selectedList'),
  addOrgBtn: document.getElementById('addOrgBtn'),
  portAlert: document.getElementById('portAlert'),
  orgTableBody: document.getElementById('orgTableBody'),
  exportBtn: document.getElementById('exportBtn'),
  copyYamlBtn: document.getElementById('copyYamlBtn'),
  cliCommand: document.getElementById('cliCommand'),
  copyCliBtn: document.getElementById('copyCliBtn'),
  yamlPreview: document.getElementById('yamlPreview'),
};

async function fetchRegistry() {
  const candidates = ['./registry/registry.json', '../registry/registry.json', '/registry/registry.json'];
  let lastErr;
  for (const url of candidates) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('無法載入 registry/registry.json（請以靜態伺服器開啟專案根目錄）');
}

function getTransitiveDeps(modId, acc = new Set()) {
  const mod = state.modulesById.get(modId);
  if (!mod) return acc;
  for (const dep of mod.requires || []) {
    if (!acc.has(dep)) {
      acc.add(dep);
      getTransitiveDeps(dep, acc);
    }
  }
  return acc;
}

function getLockedByDependents() {
  const locked = new Map();
  for (const id of state.selectedIds) {
    const deps = getTransitiveDeps(id);
    for (const dep of deps) {
      if (!locked.has(dep)) locked.set(dep, []);
      locked.get(dep).push(id);
    }
  }
  return locked;
}

function getConflictingIds() {
  const conflicts = new Map();
  for (const id of state.selectedIds) {
    const mod = state.modulesById.get(id);
    for (const cid of mod?.conflicts || []) {
      conflicts.set(cid, id);
    }
  }
  return conflicts;
}

function toggleModule(modId) {
  const conflicts = getConflictingIds();
  if (conflicts.has(modId)) return;

  if (state.selectedIds.has(modId)) {
    const locked = getLockedByDependents();
    if (locked.has(modId)) return;
    state.selectedIds.delete(modId);
  } else {
    state.selectedIds.add(modId);
    for (const dep of getTransitiveDeps(modId)) {
      state.selectedIds.add(dep);
    }
  }
  renderAll();
}

function applyPreset(key) {
  const preset = PRESETS[key];
  if (!preset) return;
  els.presetUsedCar.classList.toggle('active', key === 'usedCar');
  els.presetAssetAudit.classList.toggle('active', key === 'assetAudit');
  els.presetHoyoHub.classList.toggle('active', key === 'hoyoHub');
  els.presetCustom.classList.toggle('active', key === 'custom');

  els.projectName.value = preset.project.name;
  els.channelName.value = preset.project.channelName;
  els.projectDomain.value = preset.project.domain;
  els.pqcTlsGroup.value = preset.project.pqcTlsGroup;

  state.selectedIds = new Set();
  for (const id of preset.modules) {
    if (state.modulesById.has(id)) {
      state.selectedIds.add(id);
      for (const dep of getTransitiveDeps(id)) state.selectedIds.add(dep);
    }
  }
  state.organizations = preset.organizations.map((o) => ({ ...o }));
  renderAll();
}

function updateCategoryCounts() {
  if (!state.registry) return;
  const counts = { all: state.registry.modules.length };
  for (const m of state.registry.modules) {
    counts[m.category] = (counts[m.category] || 0) + 1;
  }
  const baseLabels = {
    all: '全部',
    security: '密碼安全',
    governance: '治理背書',
    domain: '業務領域',
    ui: '前端介面',
    integration: '外部整合',
  };
  els.categoryTabs.querySelectorAll('.tab').forEach((tab) => {
    const cat = tab.dataset.category;
    const n = counts[cat] || 0;
    tab.textContent = `${baseLabels[cat] || cat} (${n})`;
  });
}

function renderCatalog() {
  if (!state.registry) return;
  const locked = getLockedByDependents();
  const conflicts = getConflictingIds();
  const q = state.searchQuery.trim().toLowerCase();

  const visible = state.registry.modules.filter((m) => {
    if (state.activeCategory !== 'all' && m.category !== state.activeCategory) return false;
    if (!q) return true;
    const hay = `${m.id} ${m.name} ${m.summary} ${(m.tags || []).join(' ')}`.toLowerCase();
    return hay.includes(q);
  });

  els.moduleGrid.innerHTML = '';
  for (const mod of visible) {
    const isSelected = state.selectedIds.has(mod.id);
    const lockedBy = locked.get(mod.id);
    const conflictWith = conflicts.get(mod.id);

    const card = document.createElement('article');
    card.className = `mod-card${isSelected ? ' selected' : ''}${conflictWith ? ' disabled' : ''}`;

    const nsBadges = (mod.keyNamespaces || [])
      .map((ns) => `<span class="badge badge-ns">${ns}</span>`)
      .join('');

    const reqText = (mod.requires || []).length ? mod.requires.join(', ') : '無';
    const confText = (mod.conflicts || []).length ? `<div><strong>互斥模組：</strong>${mod.conflicts.join(', ')}</div>` : '';

    let btnClass = 'toggle-btn';
    let btnLabel = '＋ 加入裝配';
    let btnDisabled = false;
    if (conflictWith) {
      btnLabel = `與 ${conflictWith} 衝突`;
      btnDisabled = true;
    } else if (isSelected && lockedBy) {
      btnClass += ' locked';
      btnLabel = `✓ 必要相依（${lockedBy.length}）`;
      btnDisabled = true;
    } else if (isSelected) {
      btnClass += ' active';
      btnLabel = '✓ 已勾選';
    }

    card.innerHTML = `
      <div class="mod-head">
        <div>
          <h3 class="mod-title">${mod.name}</h3>
          <div class="mod-id">${mod.id} · v${mod.version}</div>
        </div>
      </div>
      <div class="badges">
        <span class="badge badge-official">${mod.tier.toUpperCase()}</span>
        <span class="badge badge-cat-${mod.category}">${CATEGORY_LABELS[mod.category] || mod.category}</span>
        ${nsBadges}
      </div>
      <p class="mod-summary">${mod.summary}</p>
      <div class="mod-meta">
        <div><strong>相依模組：</strong>${reqText}</div>
        ${confText}
        <div><strong>標籤：</strong>${(mod.tags || []).map((t) => `#${t}`).join(' ')}</div>
      </div>
      <div class="mod-footer">
        <span class="mod-id">${mod.path}</span>
        <button class="${btnClass}" data-mod-id="${mod.id}" ${btnDisabled ? 'disabled' : ''}>${btnLabel}</button>
      </div>
    `;

    const btn = card.querySelector('button[data-mod-id]');
    btn.addEventListener('click', () => toggleModule(mod.id));
    els.moduleGrid.appendChild(card);
  }
}

function renderSelectedSummary() {
  const ordered = (state.registry?.modules || []).filter((m) => state.selectedIds.has(m.id));
  els.selectedCount.textContent = String(ordered.length);

  const allNs = ordered.flatMap((m) => m.keyNamespaces || []);
  els.namespaceSummary.textContent = `鍵前綴：${allNs.length ? allNs.join(' ') : '(無)'}`;

  els.selectedList.innerHTML = ordered.length
    ? ordered.map((m) => `<span class="selected-pill">${m.id}@${m.version}</span>`).join('')
    : '<span class="mod-id">尚未勾選任何模組</span>';
}

function validatePorts() {
  const seen = new Map();
  const collisions = [];
  for (const org of state.organizations) {
    for (const field of ['peerPort', 'couchdbPort', 'httpsPort', 'internalHttpPort']) {
      const val = org[field];
      if (val === '' || val === null || val === undefined) continue;
      const num = Number(val);
      if (!Number.isInteger(num) || num < 1024 || num > 65535) {
        collisions.push(`${org.id}.${field} 埠號無效（${val}）`);
      } else if (seen.has(num)) {
        collisions.push(`埠號 ${num} 衝突：${seen.get(num)} 與 ${org.id}.${field}`);
      } else {
        seen.set(num, `${org.id}.${field}`);
      }
    }
  }
  if (collisions.length > 0) {
    els.portAlert.textContent = `⚠ ${collisions[0]}`;
    els.portAlert.classList.remove('hidden');
  } else {
    els.portAlert.classList.add('hidden');
  }
  return collisions;
}

function renderOrgTable() {
  els.orgTableBody.innerHTML = '';
  state.organizations.forEach((org, idx) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input data-idx="${idx}" data-field="id" value="${org.id}" /></td>
      <td><input data-idx="${idx}" data-field="mspId" value="${org.mspId}" /></td>
      <td><input data-idx="${idx}" data-field="roleSlot" value="${org.roleSlot}" /></td>
      <td><input class="num" type="number" data-idx="${idx}" data-field="peerPort" value="${org.peerPort}" /></td>
      <td><input class="num" type="number" data-idx="${idx}" data-field="couchdbPort" value="${org.couchdbPort}" /></td>
      <td><input class="num" type="number" data-idx="${idx}" data-field="httpsPort" value="${org.httpsPort}" /></td>
      <td><input class="num" type="number" data-idx="${idx}" data-field="internalHttpPort" value="${org.internalHttpPort ?? ''}" placeholder="-" /></td>
      <td><button class="del-org-btn" data-del="${idx}" title="移除組織">✕</button></td>
    `;
    tr.querySelectorAll('input').forEach((input) => {
      input.addEventListener('input', (e) => {
        const i = Number(e.target.dataset.idx);
        const f = e.target.dataset.field;
        const isNum = e.target.type === 'number';
        state.organizations[i][f] = isNum ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value;
        validatePorts();
        renderYamlOutput();
      });
    });
    tr.querySelector('button[data-del]').addEventListener('click', () => {
      if (state.organizations.length <= 2) return;
      state.organizations.splice(idx, 1);
      renderOrgTable();
      renderYamlOutput();
    });
    els.orgTableBody.appendChild(tr);
  });
  validatePorts();
}

export function buildConsortiumYaml() {
  const projectName = els.projectName.value.trim() || 'caf26m-consortium';
  const channelName = els.channelName.value.trim() || 'mainchannel';
  const domain = els.projectDomain.value.trim() || 'consortium.local';
  const pqcTlsGroup = els.pqcTlsGroup.value.trim() || 'X25519MLKEM768';

  const orderedModules = (state.registry?.modules || []).filter((m) => state.selectedIds.has(m.id));

  const orgLines = state.organizations.map((o) => {
    const lines = [
      `  - id: ${o.id}`,
      `    mspId: ${o.mspId}`,
      `    roleSlot: ${o.roleSlot}`,
      `    peerPort: ${o.peerPort}`,
      `    couchdbPort: ${o.couchdbPort}`,
      `    httpsPort: ${o.httpsPort}`,
    ];
    if (o.internalHttpPort !== '' && o.internalHttpPort !== undefined && o.internalHttpPort !== null) {
      lines.push(`    internalHttpPort: ${o.internalHttpPort}`);
    }
    return lines.join('\n');
  });

  const modLines = orderedModules.map((m) => `  - id: ${m.id}\n    version: "${m.version}"`);

  return `framework: CAF-26M
schemaVersion: "1.0"
project:
  name: ${projectName}
  channelName: ${channelName}
  domain: ${domain}

fabric:
  version: "2.5.9"
  ordererNodes: 3
  batchTimeout: "2s"
  maxMessageCount: 10
  stateDatabase: couchdb

security:
  pqcTlsGroup: "${pqcTlsGroup}"
  enforcePqcTls: true
  isolatedGateways: true

organizations:
${orgLines.join('\n')}

modules:
${modLines.join('\n')}
`;
}

function renderYamlOutput() {
  const projectName = els.projectName.value.trim() || 'caf26m-consortium';
  const yaml = buildConsortiumYaml();
  els.yamlPreview.textContent = yaml;
  els.cliCommand.textContent = `node caf26m/cli/assemble.mjs --config consortium.yaml --out dist/${projectName}`;
}

function renderAll() {
  renderCatalog();
  renderSelectedSummary();
  renderOrgTable();
  renderYamlOutput();
}

function downloadYaml() {
  const collisions = validatePorts();
  if (collisions.length > 0) {
    alert(`請先修正埠號設定錯誤：\n${collisions.join('\n')}`);
    return;
  }
  const yaml = buildConsortiumYaml();
  const blob = new Blob([yaml], { type: 'text/yaml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'consortium.yaml';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function init() {
  try {
    state.registry = await fetchRegistry();
    for (const mod of state.registry.modules) {
      state.modulesById.set(mod.id, mod);
    }
    els.registryMeta.textContent = `Registry v${state.registry.registryVersion} · ${state.registry.modules.length} 個官方模組`;
    updateCategoryCounts();
    applyPreset('usedCar');
  } catch (err) {
    els.registryMeta.textContent = '市集載入失敗';
    els.catalogAlert.textContent = `❌ ${err.message}`;
    els.catalogAlert.classList.add('alert-error');
    els.catalogAlert.classList.remove('hidden');
  }

  els.searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderCatalog();
  });

  els.categoryTabs.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      els.categoryTabs.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      state.activeCategory = tab.dataset.category;
      renderCatalog();
    });
  });

  els.presetUsedCar.addEventListener('click', () => applyPreset('usedCar'));
  els.presetAssetAudit.addEventListener('click', () => applyPreset('assetAudit'));
  els.presetHoyoHub.addEventListener('click', () => applyPreset('hoyoHub'));
  els.presetCustom.addEventListener('click', () => applyPreset('custom'));
  els.clearModulesBtn?.addEventListener('click', () => {
    state.selectedIds.clear();
    renderAll();
  });

  // 自動偵測是否透過本機啟動器（launch.bat / node cli/launcher.mjs）開啟
  initLocalLauncher();

  [els.projectName, els.channelName, els.projectDomain, els.pqcTlsGroup].forEach((input) => {
    input.addEventListener('input', renderYamlOutput);
  });

  els.addOrgBtn.addEventListener('click', () => {
    const n = state.organizations.length + 1;
    state.organizations.push({
      id: `ORG${n}`,
      mspId: `ORG${n}MSP`,
      roleSlot: `role_${n}`,
      peerPort: 7051 + (n - 1) * 1000,
      couchdbPort: 5984 + (n - 1) * 1000,
      httpsPort: 8440 + n,
      internalHttpPort: '',
    });
    renderOrgTable();
    renderYamlOutput();
  });

  els.exportBtn.addEventListener('click', downloadYaml);
  els.copyYamlBtn.addEventListener('click', async () => {
    await navigator.clipboard?.writeText(buildConsortiumYaml());
    els.copyYamlBtn.textContent = '✓ 已複製';
    setTimeout(() => { els.copyYamlBtn.textContent = '複製 YAML'; }, 1500);
  });
  els.copyCliBtn.addEventListener('click', async () => {
    await navigator.clipboard?.writeText(els.cliCommand.textContent);
    els.copyCliBtn.textContent = '✓ 已複製';
    setTimeout(() => { els.copyCliBtn.textContent = '複製'; }, 1500);
  });
}

async function initLocalLauncher() {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return;
    const data = await res.json();
    if (!data || data.mode !== 'caf26m-local-launcher') return;

    els.launcherBanner?.classList.remove('hidden');
    els.localAssembleBtn?.classList.remove('hidden');
    els.instancesPanel?.classList.remove('hidden');

    renderEnvChecks(data.env);
    await loadInstances();

    els.refreshLauncherBtn?.addEventListener('click', async () => {
      els.envChecks.textContent = '重新偵測中...';
      const r = await fetch('/api/health');
      if (r.ok) renderEnvChecks((await r.json()).env);
    });

    els.refreshInstancesBtn?.addEventListener('click', loadInstances);
    els.localAssembleBtn?.addEventListener('click', runLocalAssemble);
  } catch {
    // 純靜態模式（如 GitHub Pages），靜默維持純前端匯出模式
  }
}

function renderEnvChecks(env) {
  if (!els.envChecks || !env) return;
  const items = [
    { label: `Node ${env.node || '未知'}`, ok: Boolean(env.node) },
    { label: env.go ? `Go ${env.go}` : 'Go 未偵測（可選）', ok: Boolean(env.go) },
    { label: env.docker ? `Docker ${env.docker}` : 'Docker 未啟動（可選）', ok: Boolean(env.docker) },
  ];
  els.envChecks.innerHTML = items
    .map((it) => `<span class="env-pill ${it.ok ? 'ok' : 'warn'}">${it.ok ? '●' : '○'} ${it.label}</span>`)
    .join('');
}

async function runLocalAssemble() {
  const collisions = validatePorts();
  if (collisions.length > 0) {
    alert(`請先修正埠號設定錯誤：\n${collisions.join('\n')}`);
    return;
  }
  els.localAssembleBtn.disabled = true;
  els.localAssembleBtn.textContent = '⏳ 組裝與編譯中...';
  els.launcherLogWrap?.classList.remove('hidden');
  els.launcherLog.textContent = '正在呼叫 caf26m 裝配器並執行 go build 驗證...\n';

  try {
    const res = await fetch('/api/assemble', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ yaml: buildConsortiumYaml(), runBuild: true }),
    });
    const data = await res.json();
    if (!res.ok) {
      els.launcherLog.textContent += `\n❌ 失敗：${data.error || '未知錯誤'}`;
    } else {
      els.launcherLog.textContent = data.logs || `✅ 裝配完成：${data.outDir}`;
      await loadInstances();
    }
  } catch (err) {
    els.launcherLog.textContent += `\n❌ 連線失敗：${err.message}`;
  } finally {
    els.localAssembleBtn.disabled = false;
    els.localAssembleBtn.textContent = '🚀 本機一鍵組裝並編譯';
  }
}

async function loadInstances() {
  if (!els.instancesList) return;
  try {
    const res = await fetch('/api/instances');
    if (!res.ok) return;
    const { instances } = await res.json();
    if (!instances || instances.length === 0) {
      els.instancesList.innerHTML = '<div class="instance-meta">尚無本機實例，請點擊上方「🚀 本機一鍵組裝並編譯」建立第一個實例。</div>';
      return;
    }
    els.instancesList.innerHTML = '';
    for (const inst of instances) {
      const row = document.createElement('div');
      row.className = 'instance-item';
      row.innerHTML = `
        <div class="instance-info">
          <strong>${inst.name}</strong>
          <div class="instance-meta">${inst.orgCount} 組織 · ${inst.moduleCount} 模組 · Channel: ${inst.channelName}</div>
        </div>
        <div class="instance-actions">
          <a class="btn-chip" href="/instances/${encodeURIComponent(inst.name)}/web/" target="_blank" style="text-decoration:none">🌐 預覽前端</a>
          <button class="btn-chip" data-build="${inst.name}">🔨 編譯檢查</button>
          <button class="btn-chip" data-del-inst="${inst.name}">🗑 移除</button>
        </div>
      `;
      row.querySelector('[data-build]').addEventListener('click', async () => {
        els.launcherLogWrap?.classList.remove('hidden');
        els.launcherLog.textContent = `正在對實例 ${inst.name} 執行 go build ./... ...\n`;
        const r = await fetch(`/api/instances/${encodeURIComponent(inst.name)}/build`, { method: 'POST' });
        const d = await r.json();
        els.launcherLog.textContent += r.ok ? `✅ 編譯通過（${d.elapsedMs} ms）\n${d.output || ''}` : `❌ 編譯失敗：\n${d.error}`;
      });
      row.querySelector('[data-del-inst]').addEventListener('click', async () => {
        if (!confirm(`確定要刪除本機實例 dist/${inst.name} 嗎？`)) return;
        await fetch(`/api/instances/${encodeURIComponent(inst.name)}`, { method: 'DELETE' });
        await loadInstances();
      });
      els.instancesList.appendChild(row);
    }
  } catch {
    // ignore
  }
}

init();

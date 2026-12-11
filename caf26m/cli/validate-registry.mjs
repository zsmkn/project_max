#!/usr/bin/env node
/**
 * CAF-26M 市集總索引與模組描述檔校驗工具
 *
 * 檢查項目：
 * 1. registry/registry.json 欄位與格式
 * 2. 每個 modules/<id>/module.json 欄位、分類、層級與格式
 * 3. requires / optional 相依模組存在性
 * 4. conflicts 存在性與雙向一致性
 * 5. keyNamespaces 全域唯一性與無前綴重疊
 * 6. integrity.digest SHA-256 完整性校驗
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeModuleDigest, REPO_ROOT } from './hash-module.mjs';

const VALID_TIERS = new Set(['official', 'verified', 'community']);
const VALID_CATEGORIES = new Set(['security', 'governance', 'domain', 'integration', 'ui']);
const MOD_ID_RE = /^mod-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const DEP_RE = /^(mod-[a-z0-9]+(?:-[a-z0-9]+)*)(?:@[~^]?\d+\.\d+\.\d+)?$/;
const NS_RE = /^[A-Z][A-Z0-9_]*:$/;
const SHA256_RE = /^[a-f0-9]{64}$/;

export function stripDepVersion(depSpec) {
  const m = depSpec.match(DEP_RE);
  return m ? m[1] : null;
}

export function validateRegistry(repoRoot = REPO_ROOT) {
  const errors = [];
  const registryPath = path.join(repoRoot, 'registry', 'registry.json');
  if (!fs.existsSync(registryPath)) {
    return { ok: false, errors: [`找不到市集總索引：${registryPath}`], modules: [] };
  }

  let registry;
  try {
    registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  } catch (err) {
    return { ok: false, errors: [`registry.json JSON 解析失敗：${err.message}`], modules: [] };
  }

  if (registry.registryVersion !== '1.0') {
    errors.push(`registry.json registryVersion 必須為 "1.0"，實際為 ${registry.registryVersion}`);
  }
  if (registry.framework !== 'CAF-26M') {
    errors.push(`registry.json framework 必須為 "CAF-26M"，實際為 ${registry.framework}`);
  }
  if (!Array.isArray(registry.modules) || registry.modules.length === 0) {
    errors.push('registry.json modules 必須為非空陣列');
    return { ok: false, errors, modules: [] };
  }

  const moduleMap = new Map();

  for (const entry of registry.modules) {
    if (!MOD_ID_RE.test(entry.id || '')) {
      errors.push(`registry 項目 id 格式無效：${entry.id}`);
      continue;
    }
    if (moduleMap.has(entry.id)) {
      errors.push(`registry 重複出現模組 id：${entry.id}`);
      continue;
    }
    if (!VALID_TIERS.has(entry.tier)) {
      errors.push(`${entry.id}: 無效的 tier (${entry.tier})`);
    }
    if (!VALID_CATEGORIES.has(entry.category)) {
      errors.push(`${entry.id}: 無效的 category (${entry.category})`);
    }

    const modDir = path.join(repoRoot, entry.path || '');
    const manifestPath = path.join(modDir, 'module.json');
    if (!fs.existsSync(manifestPath)) {
      errors.push(`${entry.id}: 找不到模組描述檔 ${entry.path}/module.json`);
      continue;
    }

    let manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (err) {
      errors.push(`${entry.id}: module.json JSON 解析失敗：${err.message}`);
      continue;
    }

    if (manifest.id !== entry.id) {
      errors.push(`${entry.id}: module.json id (${manifest.id}) 與 registry 不一致`);
    }
    if (!SEMVER_RE.test(manifest.version || '')) {
      errors.push(`${entry.id}: version (${manifest.version}) 不符合 SemVer`);
    }
    if (manifest.version !== entry.version) {
      errors.push(`${entry.id}: module.json version (${manifest.version}) 與 registry (${entry.version}) 不一致`);
    }
    if (!VALID_TIERS.has(manifest.tier)) {
      errors.push(`${entry.id}: module.json tier 無效 (${manifest.tier})`);
    }
    if (!VALID_CATEGORIES.has(manifest.category)) {
      errors.push(`${entry.id}: module.json category 無效 (${manifest.category})`);
    }
    if (!manifest.description || typeof manifest.description !== 'string') {
      errors.push(`${entry.id}: 缺少 description`);
    }
    for (const arrField of ['tags', 'requires', 'optional', 'conflicts', 'keyNamespaces', 'roles']) {
      if (!Array.isArray(manifest[arrField])) {
        errors.push(`${entry.id}: ${arrField} 必須為陣列`);
      }
    }

    for (const ns of manifest.keyNamespaces || []) {
      if (!NS_RE.test(ns)) {
        errors.push(`${entry.id}: keyNamespace "${ns}" 格式無效（須大寫英數並以 : 結尾）`);
      }
    }

    if (!manifest.integrity || manifest.integrity.algorithm !== 'sha256' || !SHA256_RE.test(manifest.integrity.digest || '')) {
      errors.push(`${entry.id}: integrity.digest 格式無效，請執行 node cli/hash-module.mjs --write`);
    } else {
      const actual = computeModuleDigest(modDir);
      if (actual !== manifest.integrity.digest) {
        errors.push(`${entry.id}: integrity.digest 不符（預期 ${actual}，實際 ${manifest.integrity.digest}），請執行 node cli/hash-module.mjs --write`);
      }
    }

    moduleMap.set(entry.id, { entry, manifest, modDir });
  }

  // 跨模組相依性、雙向衝突與鍵值命名空間重疊檢查
  const namespaceOwners = [];
  for (const [id, { manifest }] of moduleMap.entries()) {
    for (const dep of manifest.requires || []) {
      const depId = stripDepVersion(dep);
      if (!depId) {
        errors.push(`${id}: requires 項目格式無效 (${dep})`);
      } else if (!moduleMap.has(depId)) {
        errors.push(`${id}: requires 相依模組 "${depId}" 不存在於 registry`);
      } else if (depId === id) {
        errors.push(`${id}: 不可相依於自身`);
      }
    }

    for (const opt of manifest.optional || []) {
      const optId = stripDepVersion(opt);
      if (!optId) {
        errors.push(`${id}: optional 項目格式無效 (${opt})`);
      } else if (!moduleMap.has(optId)) {
        errors.push(`${id}: optional 模組 "${optId}" 不存在於 registry`);
      }
    }

    for (const confId of manifest.conflicts || []) {
      if (!moduleMap.has(confId)) {
        errors.push(`${id}: conflicts 目標模組 "${confId}" 不存在於 registry`);
      } else {
        const peer = moduleMap.get(confId).manifest;
        if (!(peer.conflicts || []).includes(id)) {
          errors.push(`${id}: conflicts 與 ${confId} 未雙向一致（${confId} 缺少對 ${id} 的衝突宣告）`);
        }
      }
    }

    for (const ns of manifest.keyNamespaces || []) {
      for (const prev of namespaceOwners) {
        if (prev.ns === ns || prev.ns.startsWith(ns) || ns.startsWith(prev.ns)) {
          errors.push(`鍵值命名空間重疊：${id} (${ns}) 與 ${prev.id} (${prev.ns})`);
        }
      }
      namespaceOwners.push({ id, ns });
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    modules: Array.from(moduleMap.values()),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = validateRegistry(REPO_ROOT);
  if (!result.ok) {
    console.error('❌ CAF-26M 市集校驗失敗：');
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(`✅ CAF-26M 市集校驗通過：共 ${result.modules.length} 個模組，Schema、相依關係、衝突與鍵值命名空間皆無誤。`);
  for (const { manifest } of result.modules) {
    const nsText = manifest.keyNamespaces.length ? manifest.keyNamespaces.join(', ') : '(none)';
    console.log(`  • ${manifest.id}@${manifest.version} [${manifest.category}/${manifest.tier}] namespaces=${nsText}`);
  }
}

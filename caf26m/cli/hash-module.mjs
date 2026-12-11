#!/usr/bin/env node
/**
 * CAF-26M 模組完整性雜湊計算工具（SHA-256）
 *
 * 用法：
 *   node cli/hash-module.mjs             # 列出所有模組計算出的 SHA-256
 *   node cli/hash-module.mjs --write     # 寫入各模組 module.json 的 integrity.digest
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..');

function walkFiles(dir, baseDir = dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'vendor' || entry.name.startsWith('.')) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(full, baseDir));
    } else if (entry.isFile()) {
      files.push(path.relative(baseDir, full).replace(/\\/g, '/'));
    }
  }
  return files.sort();
}

/**
 * 計算模組目錄之決定性 SHA-256 雜湊：
 * 對所有檔案依路徑排序後雜湊；針對 module.json，先將 integrity.digest 置空以避免自我循環。
 */
export function computeModuleDigest(moduleDir) {
  const hash = crypto.createHash('sha256');
  const relFiles = walkFiles(moduleDir);
  for (const rel of relFiles) {
    hash.update(`FILE:${rel}\n`);
    const fullPath = path.join(moduleDir, rel);
    if (rel === 'module.json') {
      const manifest = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      const normalized = {
        ...manifest,
        integrity: { algorithm: 'sha256', digest: '' },
      };
      hash.update(JSON.stringify(normalized));
    } else {
      const content = fs.readFileSync(fullPath, 'utf8').replace(/\r\n/g, '\n');
      hash.update(content);
    }
    hash.update('\n');
  }
  return hash.digest('hex');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const shouldWrite = process.argv.includes('--write');
  const modulesDir = path.join(REPO_ROOT, 'modules');
  const dirs = fs.readdirSync(modulesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const modName of dirs) {
    const modDir = path.join(modulesDir, modName);
    const manifestPath = path.join(modDir, 'module.json');
    if (!fs.existsSync(manifestPath)) continue;

    const digest = computeModuleDigest(modDir);
    if (shouldWrite) {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      manifest.integrity = { algorithm: 'sha256', digest };
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
      console.log(`[UPDATED] ${modName} -> ${digest}`);
    } else {
      console.log(`${modName}: ${digest}`);
    }
  }
}

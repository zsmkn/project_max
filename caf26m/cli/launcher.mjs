#!/usr/bin/env node
/**
 * CAF-26M 本機啟動器（CurseForge Local Mode）
 *
 * 零依賴 Node.js 22+ 原生 HTTP 伺服器：
 * - 自動於 http://127.0.0.1:4260 開啟現代柔和風格工作坊介面
 * - 提供本機環境健檢（Node / Go / Docker）、一鍵組裝並編譯實例、dist/ 實例管理 API
 *
 * 用法：
 *   node cli/launcher.mjs [--port 4260] [--no-open]
 */

import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assembleConsortium } from './assemble.mjs';
import { REPO_ROOT } from './hash-module.mjs';
import { parseYAML } from './lib/yaml.mjs';

const DIST_DIR = path.join(REPO_ROOT, '..', 'dist');
const WORKSHOP_DIR = path.join(REPO_ROOT, 'workshop-ui');
const SAFE_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function toWslPath(winPath) {
  const normalized = path.resolve(winPath).replace(/\\/g, '/');
  return normalized.replace(/^([A-Za-z]):/, (_, drive) => `/mnt/${drive.toLowerCase()}`);
}

function tryExec(cmd, args, opts = {}) {
  try {
    return execFileSync(cmd, args, { stdio: 'pipe', timeout: 8000, ...opts }).toString('utf8').trim();
  } catch {
    return null;
  }
}

export function detectLocalEnv() {
  const node = process.version;

  let go = null;
  const nativeGo = tryExec('go', ['version']);
  if (nativeGo) {
    go = nativeGo.replace(/^go version\s+/, '').split(' ')[0];
  } else if (process.platform === 'win32') {
    const wslGo = tryExec('wsl', ['/usr/local/go/bin/go', 'version']);
    if (wslGo) {
      go = `${wslGo.replace(/^go version\s+/, '').split(' ')[0]} (WSL)`;
    }
  }

  let docker = null;
  const nativeDocker = tryExec('docker', ['--version']);
  if (nativeDocker) {
    docker = nativeDocker.replace(/^Docker version\s+/, '').split(',')[0];
  } else if (process.platform === 'win32') {
    const wslDocker = tryExec('wsl', ['docker', '--version']);
    if (wslDocker) {
      docker = `${wslDocker.replace(/^Docker version\s+/, '').split(',')[0]} (WSL)`;
    }
  }

  return { node, go, docker, platform: process.platform };
}

function runGoBuild(chaincodeDir) {
  const started = Date.now();
  try {
    const out = execFileSync('go', ['build', './...'], { cwd: chaincodeDir, stdio: 'pipe', timeout: 60000 }).toString('utf8');
    return { ok: true, elapsedMs: Date.now() - started, output: out.trim() };
  } catch (err) {
    if (process.platform !== 'win32' || err.code !== 'ENOENT') {
      return { ok: false, elapsedMs: Date.now() - started, error: err.stderr?.toString() || err.message };
    }
  }
  const wslDir = toWslPath(chaincodeDir);
  try {
    const out = execFileSync('wsl', ['bash', '-c', `cd '${wslDir}' && /usr/local/go/bin/go build ./...`], {
      stdio: 'pipe',
      timeout: 60000,
    }).toString('utf8');
    return { ok: true, elapsedMs: Date.now() - started, output: out.trim() };
  } catch (err) {
    return { ok: false, elapsedMs: Date.now() - started, error: err.stderr?.toString() || err.message };
  }
}

export function listInstances() {
  if (!fs.existsSync(DIST_DIR)) return [];
  const entries = fs.readdirSync(DIST_DIR, { withFileTypes: true });
  const instances = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('test-')) continue;
    const resolvedPath = path.join(DIST_DIR, entry.name, 'consortium.resolved.json');
    if (!fs.existsSync(resolvedPath)) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
      instances.push({
        name: entry.name,
        channelName: meta.project?.channelName || '-',
        domain: meta.project?.domain || '-',
        orgCount: (meta.organizations || []).length,
        moduleCount: (meta.resolvedModules || []).length,
        path: path.join(DIST_DIR, entry.name),
      });
    } catch {
      // skip malformed metadata
    }
  }
  return instances.sort((a, b) => a.name.localeCompare(b.name));
}

function sendJSON(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > 1024 * 1024) {
        reject(new Error('Request body 超過 1MB 上限'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function serveStaticFile(res, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(filePath).pipe(res);
}

export function createLauncherServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname);

    try {
      // API Routes
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJSON(res, 200, { mode: 'caf26m-local-launcher', env: detectLocalEnv() });
      }

      if (req.method === 'GET' && pathname === '/api/instances') {
        return sendJSON(res, 200, { instances: listInstances() });
      }

      if (req.method === 'POST' && pathname === '/api/assemble') {
        const raw = await readRequestBody(req);
        const { yaml, runBuild = true } = JSON.parse(raw || '{}');
        if (!yaml || typeof yaml !== 'string') {
          return sendJSON(res, 400, { error: '缺少 consortium.yaml 內容' });
        }
        const parsed = parseYAML(yaml);
        const projectName = parsed?.project?.name;
        if (!projectName || !SAFE_NAME_RE.test(projectName)) {
          return sendJSON(res, 400, { error: `專案名稱無效：${projectName}` });
        }

        const tmpYaml = path.join(os.tmpdir(), `caf26m-${Date.now()}.yaml`);
        fs.writeFileSync(tmpYaml, yaml, 'utf8');
        let result;
        try {
          const outDir = path.join(DIST_DIR, projectName);
          result = assembleConsortium({ configPath: tmpYaml, outDir, repoRoot: REPO_ROOT });
        } finally {
          fs.rmSync(tmpYaml, { force: true });
        }

        const logLines = [
          `✅ 裝配完成：${result.project.name}`,
          `📁 輸出目錄：${result.outDir}`,
          `🧩 拓樸解析模組：${result.resolvedModules.join(' -> ')}`,
          `⚙️ 註冊鏈碼模組：${result.chaincodeModules.join(', ')}`,
        ];

        if (runBuild) {
          logLines.push('\n[Go Build] 開始驗證編譯 chaincode/...');
          const buildRes = runGoBuild(path.join(result.outDir, 'chaincode'));
          if (buildRes.ok) {
            logLines.push(`✅ go build ./... 通過（耗時 ${buildRes.elapsedMs} ms）`);
          } else {
            logLines.push(`⚠️ go build 失敗（${buildRes.elapsedMs} ms）：\n${buildRes.error}`);
            return sendJSON(res, 500, { error: logLines.join('\n'), outDir: result.outDir });
          }
        }
        return sendJSON(res, 200, { ok: true, outDir: result.outDir, logs: logLines.join('\n') });
      }

      const buildMatch = pathname.match(/^\/api\/instances\/([^/]+)\/build$/);
      if (req.method === 'POST' && buildMatch) {
        const name = buildMatch[1];
        if (!SAFE_NAME_RE.test(name)) return sendJSON(res, 400, { error: '無效的實例名稱' });
        const ccDir = path.join(DIST_DIR, name, 'chaincode');
        if (!fs.existsSync(ccDir)) return sendJSON(res, 404, { error: `找不到實例 ${name}` });
        const buildRes = runGoBuild(ccDir);
        return sendJSON(res, buildRes.ok ? 200 : 500, buildRes);
      }

      const delMatch = pathname.match(/^\/api\/instances\/([^/]+)$/);
      if (req.method === 'DELETE' && delMatch) {
        const name = delMatch[1];
        if (!SAFE_NAME_RE.test(name)) return sendJSON(res, 400, { error: '無效的實例名稱' });
        const target = path.join(DIST_DIR, name);
        if (fs.existsSync(target)) {
          fs.rmSync(target, { recursive: true, force: true });
        }
        return sendJSON(res, 200, { ok: true });
      }

      // Static Assets: 已組裝實例產出的前端預覽（/instances/<name>/web/...）
      const instWebMatch = pathname.match(/^\/instances\/([^/]+)\/web\/(.*)$/);
      if (req.method === 'GET' && instWebMatch) {
        const name = instWebMatch[1];
        if (!SAFE_NAME_RE.test(name)) {
          res.writeHead(400);
          return res.end('Invalid instance name');
        }
        const webRoot = path.resolve(DIST_DIR, name, 'web');
        const subRel = instWebMatch[2] || 'index.html';
        const targetFile = path.resolve(webRoot, subRel);
        if (!targetFile.startsWith(webRoot)) {
          res.writeHead(403);
          return res.end('Forbidden');
        }
        return serveStaticFile(res, targetFile);
      }

      // Static Assets
      if (pathname === '/registry/registry.json') {
        return serveStaticFile(res, path.join(REPO_ROOT, 'registry', 'registry.json'));
      }
      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const fullPath = path.resolve(WORKSHOP_DIR, rel);
      if (!fullPath.startsWith(WORKSHOP_DIR)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      return serveStaticFile(res, fullPath);
    } catch (err) {
      return sendJSON(res, 500, { error: err.message });
    }
  });
}

function openBrowser(targetUrl) {
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', targetUrl], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [targetUrl], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [targetUrl], { detached: true, stdio: 'ignore' }).unref();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const portIdx = process.argv.indexOf('--port');
  const port = portIdx !== -1 ? Number(process.argv[portIdx + 1]) : Number(process.env.PORT || 4260);
  const noOpen = process.argv.includes('--no-open');

  const server = createLauncherServer();
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}/`;
    console.log('======================================================');
    console.log('  CAF-26M 本機啟動器（CurseForge Local Mode）已啟動');
    console.log(`  開啟網址：${url}`);
    console.log('  按 Ctrl+C 可關閉本機啟動器');
    console.log('======================================================');
    if (!noOpen) openBrowser(url);
  });
}

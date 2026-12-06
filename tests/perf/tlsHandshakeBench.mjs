// 量測 TLS 1.3 握手延遲對照：X25519MLKEM768（後量子混合）vs X25519 vs prime256v1
// 執行方式：cd tests/perf && node tlsHandshakeBench.mjs
// 需要 Node.js 22+（內建 OpenSSL 3.5+）。
import tls from 'node:tls';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

const WARMUP = 30;
const ITERATIONS = 200;
const GROUPS = ['X25519MLKEM768', 'X25519', 'prime256v1'];

function createTempSelfSignedCert() {
  const dir = mkdtempSync(path.join(tmpdir(), 'pqc-tls-bench-'));
  const keyPath = path.join(dir, 'server.key');
  const certPath = path.join(dir, 'server.crt');
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
    '-keyout', keyPath, '-out', certPath,
    '-days', '1', '-nodes', '-subj', '/CN=localhost',
  ], { stdio: 'ignore' });
  const key = readFileSync(keyPath);
  const cert = readFileSync(certPath);
  rmSync(dir, { recursive: true, force: true });
  return { key, cert };
}

function measureOneHandshake(port, group) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const socket = tls.connect({
      host: '127.0.0.1',
      port,
      minVersion: 'TLSv1.3',
      maxVersion: 'TLSv1.3',
      ecdhCurve: group,
      rejectUnauthorized: false,
      session: undefined, // 強制完整握手，停用 session resumption
    }, () => {
      const elapsedMs = performance.now() - t0;
      const negotiated = socket.getEphemeralKeyInfo?.() || {};
      socket.end();
      resolve({ elapsedMs, negotiated });
    });
    socket.on('error', reject);
  });
}

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const mean = sorted.reduce((s, v) => s + v, 0) / n;
  const variance = sorted.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
  const sd = Math.sqrt(variance);
  const pct = (p) => sorted[Math.min(n - 1, Math.floor((p / 100) * n))];
  return {
    n,
    meanMs: Number(mean.toFixed(3)),
    sdMs: Number(sd.toFixed(3)),
    minMs: Number(sorted[0].toFixed(3)),
    p50Ms: Number(pct(50).toFixed(3)),
    p95Ms: Number(pct(95).toFixed(3)),
    p99Ms: Number(pct(99).toFixed(3)),
    maxMs: Number(sorted[n - 1].toFixed(3)),
  };
}

async function benchGroup(group, certPair) {
  const server = tls.createServer({
    key: certPair.key,
    cert: certPair.cert,
    minVersion: 'TLSv1.3',
    maxVersion: 'TLSv1.3',
    ecdhCurve: group,
    sessionTimeout: 0,
  }, (socket) => {
    socket.resume();
    socket.on('error', () => {});
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    for (let i = 0; i < WARMUP; i++) {
      await measureOneHandshake(port, group);
    }
    const samples = [];
    for (let i = 0; i < ITERATIONS; i++) {
      const { elapsedMs } = await measureOneHandshake(port, group);
      samples.push(elapsedMs);
    }
    return { group, ...stats(samples) };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function main() {
  const certPair = createTempSelfSignedCert();
  const results = [];
  for (const group of GROUPS) {
    const r = await benchGroup(group, certPair);
    results.push(r);
  }

  const outDir = path.resolve('reports');
  mkdirSync(outDir, { recursive: true });
  const payload = {
    timestamp: new Date().toISOString(),
    nodeVersion: process.versions.node,
    opensslVersion: process.versions.openssl,
    warmup: WARMUP,
    iterations: ITERATIONS,
    results,
  };
  writeFileSync(path.join(outDir, 'tls_handshake_bench.json'), JSON.stringify(payload, null, 2));

  console.log('\n=== TLS 1.3 Full Handshake Benchmark (ms) ===');
  console.table(results);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

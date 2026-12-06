// 自動化嚴謹效能測試排程器：
// 1. 採集主機硬體、Docker 容器數、Fabric configtx 出塊參數
// 2. 執行 Go PQC Microbenchmark（Phase 1）與 TLS 握手基準（Phase 2）
// 3. 連續執行 N 次（預設 3 次）Hyperledger Caliper benchmarkConfig.yaml，
//    每次皆同步採樣 docker stats CPU/RAM 峰值，最後彙算 Mean ± SD 輸出 Markdown 報告。
//
// 用法：
//   cd tests/perf
//   RUNS=3 node runRigorousSuite.mjs
//   RUNS=3 SKIP_SWEEP=0 node runRigorousSuite.mjs   # 連同 benchmarkSweep.yaml 一起重跑
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const RUNS = Number(process.env.RUNS || 3);
const RUN_SWEEP = process.env.SKIP_SWEEP === '0';
const REPORTS_DIR = path.resolve('reports');
mkdirSync(REPORTS_DIR, { recursive: true });

function safeExec(cmd, args, opts = {}) {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', ...opts }).trim();
  } catch (e) {
    return `N/A (${e.message.split('\n')[0]})`;
  }
}

function collectEnvironmentInfo() {
  const cpus = os.cpus();
  const totalRamGB = (os.totalmem() / (1024 ** 3)).toFixed(2);
  const containerCount = safeExec('bash', ['-lc', 'docker ps -q | wc -l']);
  const dockerVer = safeExec('docker', ['version', '--format', '{{.Server.Version}}']);
  const configtxPath = path.resolve('../../network/configtx/configtx.yaml');
  let batchTimeout = 'N/A';
  let maxMessageCount = 'N/A';
  if (existsSync(configtxPath)) {
    const txt = readFileSync(configtxPath, 'utf8');
    batchTimeout = (txt.match(/BatchTimeout:\s*([^\n#]+)/) || [])[1]?.trim() || 'N/A';
    maxMessageCount = (txt.match(/MaxMessageCount:\s*([^\n#]+)/) || [])[1]?.trim() || 'N/A';
  }
  return {
    timestamp: new Date().toISOString(),
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()} (${os.arch()})`,
    cpuModel: cpus[0]?.model || 'Unknown',
    cpuCores: cpus.length,
    totalRamGB,
    dockerVersion: dockerVer,
    runningContainers: Number(containerCount) || containerCount,
    nodeVersion: process.versions.node,
    opensslVersion: process.versions.openssl,
    fabricBatchTimeout: batchTimeout,
    fabricMaxMessageCount: maxMessageCount,
  };
}

function startDockerStatsSampler(intervalMs = 2000) {
  const peaks = new Map();
  let stopped = false;
  const timer = setInterval(() => {
    if (stopped) return;
    try {
      const out = execFileSync('docker', [
        'stats', '--no-stream', '--format', '{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}',
      ], { encoding: 'utf8' });
      for (const line of out.split('\n')) {
        if (!line.trim()) continue;
        const [name, cpuStr, memStr] = line.split('\t');
        const cpu = parseFloat(cpuStr.replace('%', '')) || 0;
        const prev = peaks.get(name) || { maxCpu: 0, sampleMem: memStr };
        if (cpu >= prev.maxCpu) {
          peaks.set(name, { maxCpu: cpu, sampleMem: memStr });
        }
      }
    } catch {
      // ignore transient docker stats error
    }
  }, intervalMs);

  return () => {
    stopped = true;
    clearInterval(timer);
    return Object.fromEntries(peaks.entries());
  };
}

function parseCaliperSummaryHtml(htmlPath) {
  const html = readFileSync(htmlPath, 'utf8');
  const summaryMatch = html.match(/id="benchmarksummary"[\s\S]*?<\/table>/);
  if (!summaryMatch) throw new Error(`找不到 benchmarksummary 表格：${htmlPath}`);
  const rows = [...summaryMatch[0].matchAll(/<tr>([\s\S]*?)<\/tr>/g)];
  const parsed = [];
  for (const row of rows.slice(1)) {
    const cells = [...row[1].matchAll(/<td>([\s\S]*?)<\/td>/g)].map((m) => m[1].trim());
    if (cells.length >= 8) {
      parsed.push({
        name: cells[0],
        succ: Number(cells[1]),
        fail: Number(cells[2]),
        sendRate: Number(cells[3]),
        maxLatency: Number(cells[4]),
        minLatency: Number(cells[5]),
        avgLatency: Number(cells[6]),
        throughput: Number(cells[7]),
      });
    }
  }
  return parsed;
}

function meanSd(nums) {
  const n = nums.length;
  const mean = nums.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1
    ? Math.sqrt(nums.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1))
    : 0;
  return { mean: Number(mean.toFixed(2)), sd: Number(sd.toFixed(2)) };
}

function runCmdStreaming(cmd, args, cwd = process.cwd()) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: 'inherit', shell: true });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited with ${code}`))));
  });
}

async function main() {
  const envInfo = collectEnvironmentInfo();
  console.log('\n=== 環境規格採集 ===');
  console.log(envInfo);

  // 1. 跑 Go PQC Microbenchmark
  console.log('\n=== [1/4] 執行 Go PQC Microbenchmark ===');
  await runCmdStreaming(
    'go test -mod=vendor -bench="^Benchmark(Verify|Sign)_" -benchmem -count=5 ./contract/... | tee ../../tests/perf/reports/pqc_go_microbench.txt',
    [],
    path.resolve('../../chaincode/vehicle'),
  );

  // 2. 跑 TLS 握手對照
  console.log('\n=== [2/4] 執行 TLS 1.3 握手對照（X25519MLKEM768 vs X25519 vs P-256） ===');
  await runCmdStreaming('node tlsHandshakeBench.mjs', []);

  // 3. 連續執行 RUNS 次 Caliper benchmarkConfig.yaml
  console.log(`\n=== [3/4] 執行 ${RUNS} 次 Caliper 基準壓測（每次重新 seed 確保初始車輛狀態一致） ===`);
  const allRuns = [];
  const dockerPeaksAll = [];

  for (let i = 1; i <= RUNS; i++) {
    console.log(`\n--- Caliper Run ${i}/${RUNS} ---`);
    await runCmdStreaming('npm run seed', []);
    await runCmdStreaming('npm run config', []);
    const reportPath = path.join(REPORTS_DIR, `run_${i}.html`);
    const stopStats = startDockerStatsSampler(2000);
    try {
      await runCmdStreaming(
        `npx caliper launch manager --caliper-workspace . --caliper-networkconfig networkConfig.yaml --caliper-benchconfig benchmarkConfig.yaml --caliper-flow-only-test --caliper-report-path "${reportPath}"`,
        [],
      );
    } finally {
      dockerPeaksAll.push(stopStats());
    }
    allRuns.push(parseCaliperSummaryHtml(reportPath));
  }

  // 彙算 Mean ± SD
  const roundNames = allRuns[0].map((r) => r.name);
  const aggregated = roundNames.map((name) => {
    const items = allRuns.map((run) => run.find((r) => r.name === name));
    const tps = meanSd(items.map((x) => x.throughput));
    const avgLat = meanSd(items.map((x) => x.avgLatency));
    const maxLat = meanSd(items.map((x) => x.maxLatency));
    const sendRate = meanSd(items.map((x) => x.sendRate));
    const totalSucc = items.reduce((s, x) => s + x.succ, 0);
    const totalFail = items.reduce((s, x) => s + x.fail, 0);
    return {
      name,
      runs: RUNS,
      totalSucc,
      totalFail,
      sendRate: `${sendRate.mean} ± ${sendRate.sd}`,
      avgLatency: `${avgLat.mean} ± ${avgLat.sd}`,
      maxLatency: `${maxLat.mean} ± ${maxLat.sd}`,
      throughput: `${tps.mean} ± ${tps.sd}`,
    };
  });

  // 4. 選配：重跑 benchmarkSweep.yaml
  if (RUN_SWEEP) {
    console.log('\n=== [4/4] 執行負載掃描（benchmarkSweep.yaml） ===');
    await runCmdStreaming('npm run seed', []);
    await runCmdStreaming('npm run benchmark:sweep', []);
  }

  // 輸出彙整 Markdown 報告
  const mdLines = [
    '# 嚴謹效能評估彙整報告（自動產出）',
    '',
    '## 1. 實驗環境與出塊參數',
    `- 測試時間：${envInfo.timestamp}`,
    `- 主機作業系統：${envInfo.platform}`,
    `- CPU：${envInfo.cpuModel}（${envInfo.cpuCores} vCPU）`,
    `- 記憶體：${envInfo.totalRamGB} GiB`,
    `- Docker Engine：${envInfo.dockerVersion}（運行容器總數：${envInfo.runningContainers}）`,
    `- Node.js / OpenSSL：${envInfo.nodeVersion} / ${envInfo.opensslVersion}`,
    `- Fabric 出塊參數：\`BatchTimeout = ${envInfo.fabricBatchTimeout}\`、\`MaxMessageCount = ${envInfo.fabricMaxMessageCount}\``,
    '',
    `## 2. Caliper 多次重複量測結果（${RUNS} 次獨立試驗，Mean ± SD）`,
    '',
    '| 回合 | 總成功 / 總失敗 | 送出速率 (TPS) | 平均延遲 (s) | 最大延遲 (s) | 實際吞吐量 (TPS) |',
    '| :--- | :---: | :---: | :---: | :---: | :---: |',
    ...aggregated.map((r) => `| ${r.name} | ${r.totalSucc} / ${r.totalFail} | ${r.sendRate} | ${r.avgLatency} | ${r.maxLatency} | ${r.throughput} |`),
    '',
    '## 3. 附檔位置',
    '- Go PQC 微基準原始輸出：`tests/perf/reports/pqc_go_microbench.txt`',
    '- TLS 1.3 握手對照結果：`tests/perf/reports/tls_handshake_bench.json`',
    '- Caliper 各回合原始報告：`tests/perf/reports/run_1.html` ~ `run_N.html`',
  ];

  const outMd = path.join(REPORTS_DIR, 'rigorous_summary.md');
  writeFileSync(outMd, mdLines.join('\n'), 'utf8');
  writeFileSync(
    path.join(REPORTS_DIR, 'rigorous_summary.json'),
    JSON.stringify({ envInfo, aggregated, allRuns, dockerPeaksAll }, null, 2),
  );
  console.log(`\n✅ 全部完成！請檢視：${outMd}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

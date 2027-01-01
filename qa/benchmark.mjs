#!/usr/bin/env node
/**
 * Benchmark: the Blood `anoa-clone` vs the upstream C++ `anoa` CLI.
 *
 * Measures process-startup latency and browser-attached command round-trips
 * with identical argv through one harness, so per-command overhead is the
 * same for both binaries. Both binaries keep their own real headless browser
 * (clone -> headless Chromium; upstream -> WebKitGTK); engine cost is part of
 * what is measured and is called out in the report.
 *
 * Usage:
 *   BLOOD_BIN=/path/to/anoa-clone UPSTREAM_BIN=/path/to/anoa node qa/benchmark.mjs
 *
 * Prints a text table and a single JSON document (key: "report") on stdout.
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const BLOOD_BIN = process.env.BLOOD_BIN || path.resolve(repoRoot, 'anoa-clone');
const UPSTREAM_BIN = process.env.UPSTREAM_BIN || '/tmp/anoa-bench/upstream/anoa';
const FIXTURE_SERVER = path.resolve(here, 'fixture-server.mjs');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function fmt(x, d = 2) {
  return Number(x).toFixed(d);
}

// ---------------------------------------------------------------------------
// Timed CLI invocation
function timed(bin, args, { input = undefined, timeout = 30000 } = {}) {
  const t0 = process.hrtime.bigint();
  const r = spawnSync(bin, args, {
    encoding: 'utf8',
    input,
    timeout,
    maxBuffer: 64 * 1024 * 1024,
  });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  return { ms, code: r.status ?? -1, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}

const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------------------
// Fixture server (child process), same as qa/e2e.mjs
function startFixtureServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [FIXTURE_SERVER], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error(`fixture server timeout: ${err}`));
    }, 8000);
    child.stdout.on('data', (c) => {
      out += c.toString();
      const m = out.match(/FIXTURE_PORT=(\d+)/);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ child, url: `http://127.0.0.1:${m[1]}/`, port: Number(m[1]) });
      }
    });
    child.stderr.on('data', (c) => { err += c.toString(); });
    child.once('error', (e) => { if (!settled) { settled = true; clearTimeout(timer); reject(e); } });
  });
}
function stopFixture(fixture) {
  return new Promise((resolve) => {
    if (!fixture || !fixture.child) return resolve();
    if (fixture.child.exitCode !== null) return resolve();
    fixture.child.once('exit', () => resolve());
    try { fixture.child.kill('SIGTERM'); } catch { /* ignore */ }
    setTimeout(() => { try { fixture.child.kill('SIGKILL'); } catch { /* ignore */ } resolve(); }, 1200).unref();
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close((e) => (e ? reject(e) : resolve(port)));
    });
  });
}

// ---------------------------------------------------------------------------
// Browser lifecycle
async function startBrowser(bin) {
  const port = await freePort();
  const dir = mkdtempSync(path.join(tmpdir(), 'anobench-'));
  const proc = spawn(bin, ['--headless', '--port', String(port), '--user-data-dir', dir], {
    stdio: ['ignore', 'ignore', 'ignore'],
    env: { ...process.env, NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' },
  });
  const deadline = Date.now() + 30000;
  for (;;) {
    if (proc.exitCode !== null || proc.signalCode !== null) {
      throw new Error(`${bin} exited ${proc.exitCode} before ready`);
    }
    const r = timed(bin, ['status', '--port', String(port)]);
    if (r.code === 0) break;
    if (Date.now() >= deadline) throw new Error(`${bin} never became ready: ${r.err}`);
    await sleep(200);
  }
  return { bin, proc, port, dir };
}

async function stopBrowser(b) {
  if (b.proc.exitCode === null && b.proc.signalCode === null) {
    try { b.proc.kill('SIGKILL'); } catch { /* ignore */ }
  }
  await sleep(150);
  try { rmSync(b.dir, { recursive: true, force: true }); } catch { /* ignore */ }
}

// Recursive resident-memory of a process tree (VmRSS of pid + descendants).
function treeRssKb(pid) {
  const seen = new Set();
  let total = 0;
  const walk = (p) => {
    if (seen.has(p) || p <= 0) return;
    seen.add(p);
    try {
      const status = readFileSync(`/proc/${p}/status`, 'utf8');
      const m = status.match(/^VmRSS:\s+(\d+)\s*kB/m);
      if (m) total += Number(m[1]);
    } catch { return; }
    try {
      const kids = readFileSync(`/proc/${p}/task/${p}/children`, 'utf8').trim().split(/\s+/).filter(Boolean).map(Number);
      kids.forEach(walk);
    } catch { /* ignore */ }
  };
  walk(pid);
  return total;
}

// ---------------------------------------------------------------------------
// Per-command measurement
function measure(bin, args, iterations, { port = null, input = undefined } = {}) {
  const full = port != null ? [...args, '--port', String(port)] : args;
  // Warm up once.
  timed(bin, full, { input });
  const samples = [];
  for (let i = 0; i < iterations; i++) samples.push(timed(bin, full, { input }).ms);
  return { median_ms: median(samples), min_ms: Math.min(...samples), samples };
}

async function benchBinary(bin, fixtureUrl) {
  const result = { binary: bin, size_bytes: null, metrics: {} };
  try { result.size_bytes = statSync(bin).size; } catch { /* ignore */ }

  // Process-only metrics (no browser).
  result.metrics.version = measure(bin, ['--version'], 30);
  result.metrics.help = measure(bin, ['help'], 15);

  const b = await startBrowser(bin);
  try {
    const p = (a) => [a, '--port', String(b.port)];
    // Warm the page and helpers.
    timed(bin, ['open', fixtureUrl, '--port', String(b.port)]);
    timed(bin, ['snapshot', '-i', '--port', String(b.port)]);
    timed(bin, ['eval', 'document.title', '--port', String(b.port)]);
    timed(bin, ['get', 'text', '--port', String(b.port)]);

    result.metrics.status = measure(bin, ['status'], 20, { port: b.port });
    result.metrics.open = measure(bin, ['open', fixtureUrl], 10, { port: b.port });
    result.metrics.snapshot = measure(bin, ['snapshot', '-i'], 15, { port: b.port });
    result.metrics.eval = measure(bin, ['eval', 'document.title'], 30, { port: b.port });
    result.metrics.get_text = measure(bin, ['get', 'text'], 15, { port: b.port });

    result.rss_kb = treeRssKb(b.proc.pid);
  } finally {
    await stopBrowser(b);
  }
  return result;
}

// ---------------------------------------------------------------------------
async function main() {
  if (!existsSync(BLOOD_BIN)) throw new Error(`clone binary not found: ${BLOOD_BIN}`);
  if (!existsSync(UPSTREAM_BIN)) throw new Error(`upstream binary not found: ${UPSTREAM_BIN}`);

  const fixture = await startFixtureServer();

  const results = [];
  try {
    results.push(await benchBinary(BLOOD_BIN, fixture.url));
    results.push(await benchBinary(UPSTREAM_BIN, fixture.url));
  } finally {
    await stopFixture(fixture);
  }

  // Text table.
  const rows = ['version', 'help', 'status', 'open', 'snapshot', 'eval', 'get_text'];
  const labels = { version: '--version', help: 'help', status: 'status', open: 'open (load)', snapshot: 'snapshot -i', eval: 'eval title', get_text: 'get text' };
  console.log('\n=== anoa CLI benchmark (median ms, lower is better) ===');
  console.log('metric              clone (Blood)   upstream (C++)');
  for (const r of rows) {
    const a = results[0].metrics[r].median_ms;
    const bm = results[1].metrics[r].median_ms;
    console.log(
      `${labels[r].padEnd(22)} ${fmt(a).padStart(9)}      ${fmt(bm).padStart(9)}`,
    );
  }
  console.log(`\nbinary size         ${results[0].size_bytes} B    ${results[1].size_bytes} B`);
  console.log(`browser tree RSS    ${results[0].rss_kb} kB    ${results[1].rss_kb} kB\n`);

  const report = {
    generated: new Date().toISOString(),
    clone: { binary: BLOOD_BIN, ...results[0] },
    upstream: { binary: UPSTREAM_BIN, ...results[1] },
  };
  console.log('BENCH_RESULT ' + JSON.stringify(report));
}

main().catch((err) => {
  console.error(`benchmark failed: ${err && (err.stack || err.message)}`);
  process.exit(1);
});

#!/usr/bin/env node
/**
 * Independent, offline E2E QA harness for the anoa CLI clone.
 *
 * Drives the real binary through argv/exit codes against a local Node HTTP
 * fixture server and a headless browser started by the binary itself. Uses
 * only Node built-ins; no network access is required.
 *
 * Binary: $ANOA_BIN, or <repo>/anoa-clone.
 * Usage:  node qa/e2e.mjs
 */

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const BIN = process.env.ANOA_BIN || path.resolve(repoRoot, 'anoa-clone');
let browserPort = 0;

const HOME_TITLE = 'Anoa QA Home';
const PAGE2_TITLE = 'Anoa QA Page 2';
const HELP_GROUPS = [
  'browser', 'tabs', 'navigate', 'inspect', 'interact',
  'capture', 'state', 'debug', 'agents',
];

const HOME_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${HOME_TITLE}</title>
</head>
<body>
  <h1>${HOME_TITLE}</h1>
  <p>Welcome to the offline QA fixture.</p>
  <a href="/page2">Learn more</a>
  <button id="go" onclick="window.__hit = 1">Go</button>
  <label for="q">Search</label>
  <input id="q" placeholder="Search">
</body>
</html>
`;

const PAGE2_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${PAGE2_TITLE}</title>
</head>
<body>
  <h1>Page Two</h1>
  <p>Second fixture page.</p>
  <a href="/">Back home</a>
</body>
</html>
`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function oneLine(value, max = 340) {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max)}...` : s;
}

/** Run the CLI. Never throws on non-zero exit; the exit code is the result. */
function run(args, { input } = {}) {
  const r = spawnSync(BIN, args, {
    encoding: 'utf8',
    input,
    timeout: 30000,
    maxBuffer: 16 * 1024 * 1024,
  });
  let err = r.stderr || '';
  if (r.error) err += `${err ? '\n' : ''}${r.error.message}`;
  return {
    code: r.status ?? -1,
    out: (r.stdout || '').trim(),
    err: err.trim(),
  };
}

/** Run one command against the browser this harness started. */
function anoa(...args) {
  return run([...args, '--port', String(browserPort)]);
}

function ok(r, label) {
  assert.equal(r.code, 0, `${label} exited ${r.code}: ${r.err || r.out || '(no output)'}`);
  return r;
}

// ---------------------------------------------------------------------------
// Fixtures

const FIXTURE_SERVER = path.resolve(repoRoot, 'qa', 'fixture-server.mjs');

// Runs the fixture HTTP server as a separate child process. The harness uses
// `spawnSync` for every CLI invocation, which blocks this process's event
// loop, so an in-process server would never answer while the CLI runs.
function startFixtureServer() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [FIXTURE_SERVER], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error(`fixture server did not report its port: ${oneLine(err) || oneLine(out)}`));
    }, 8000);
    function onOut(chunk) {
      out += chunk.toString();
      const m = out.match(/FIXTURE_PORT=(\d+)/);
      if (m && !settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ child, url: `http://127.0.0.1:${m[1]}`, port: Number(m[1]) });
      }
    }
    child.stdout.on('data', onOut);
    child.stderr.on('data', (chunk) => {
      err += chunk.toString();
    });
    child.once('error', (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    });
    child.once('exit', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`fixture server exited ${code} before reporting its port: ${oneLine(err)}`));
      }
    });
  });
}

function closeFixtureServer(child) {
  return new Promise((resolve) => {
    if (!child) return resolve();
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', () => resolve());
    try { child.kill('SIGTERM'); } catch { /* ignore */ }
    setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { /* ignore */ }
      resolve();
    }, 1200).unref();
  });
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

// ---------------------------------------------------------------------------
// Checks / summary

const results = [];

async function check(name, fn) {
  try {
    await fn();
    results.push({ status: 'PASS', name });
    console.log(`PASS  ${name}`);
    return true;
  } catch (err) {
    results.push({ status: 'FAIL', name });
    console.log(`FAIL  ${name}: ${oneLine(err && (err.message || err))}`);
    return false;
  }
}

function skip(name, reason) {
  results.push({ status: 'SKIP', name });
  console.log(`SKIP  ${name} (${reason})`);
}

function printSummary() {
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const skipped = results.filter((r) => r.status === 'SKIP').length;
  console.log(`\nSummary: ${passed} passed, ${failed} failed${skipped ? `, ${skipped} skipped` : ''}`);
}

// ---------------------------------------------------------------------------
// Offline checks (no browser required)

const offlineChecks = [
  ['help exits 0 and prints grouped help', () => {
    const r = run(['help']);
    ok(r, 'help');
    assert.ok(r.out.length > 0, 'help printed nothing');
    for (const group of HELP_GROUPS) {
      assert.match(r.out, new RegExp(`\\b${group}\\b`), `help missing group ${group}`);
    }
    for (const flag of ['--headless', '--port', '--user-data-dir']) {
      assert.ok(r.out.includes(flag), `help missing ${flag}`);
    }
  }],

  ['--help and -h print the same grouped help', () => {
    const base = ok(run(['help']), 'help');
    for (const flag of ['--help', '-h']) {
      const r = run([flag]);
      ok(r, flag);
      assert.equal(r.out, base.out, `${flag} differs from help`);
    }
  }],

  ['every advertised help group exits 0 with content', () => {
    for (const group of HELP_GROUPS) {
      const r = run(['help', group]);
      ok(r, `help ${group}`);
      assert.ok(r.out.length > 0, `help ${group} printed nothing`);
    }
  }],

  ['unknown help group exits 2', () => {
    const r = run(['help', 'nope']);
    assert.equal(r.code, 2, `expected exit 2, got ${r.code}: ${r.err || r.out}`);
    assert.ok((r.err + r.out).length > 0, 'expected a diagnostic');
  }],

  ['skills list works with no browser', () => {
    const r = ok(run(['skills', 'list']), 'skills list');
    assert.match(r.out, /core/);
    assert.match(r.out, /commands/);
  }],

  ['skills get core works with no browser', () => {
    const r = ok(run(['skills', 'get', 'core']), 'skills get core');
    assert.match(r.out, /snapshot/);
    assert.match(r.out, /@e/);
  }],

  ['skills get commands documents the command set with no browser', () => {
    const r = ok(run(['skills', 'get', 'commands']), 'skills get commands');
    for (const verb of ['snapshot', 'click', 'find', 'cookies', 'storage',
                        'console', 'network', 'wait', 'screenshot']) {
      assert.ok(r.out.includes(`anoa ${verb}`), `commands reference missing \`anoa ${verb}\``);
    }
  }],

  ['unknown command exits 2', () => {
    const r = run(['blahblah']);
    assert.equal(r.code, 2, `expected exit 2, got ${r.code}: ${r.err || r.out}`);
    assert.match(r.err, /unknown command/i);
    assert.ok(r.err.includes('blahblah'), 'error did not name the unknown command');
    assert.match(r.err, /help/i);
  }],

  ['no browser listening exits 3', async () => {
    const port = await getFreePort();
    const r = run(['status', '--port', String(port), '--json']);
    assert.equal(r.code, 3, `expected exit 3, got ${r.code}: ${r.err || r.out}`);
    assert.ok((r.err + r.out).length > 0, 'expected a diagnostic');
  }],
];

// ---------------------------------------------------------------------------
// Browser lifecycle / helpers

let fixture = null;
let browser = null;
let userDataDir = null;
let browserLog = '';
let browserSpawnError = null;

function appendBrowserLog(chunk) {
  if (browserLog.length < 12000) browserLog += chunk.toString();
}

async function launchBrowser() {
  browserPort = await getFreePort();
  userDataDir = mkdtempSync(path.join(tmpdir(), 'anoa-qa-'));
  browser = spawn(BIN, [
    '--headless',
    '--port', String(browserPort),
    '--user-data-dir', userDataDir,
  ], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NO_PROXY: '127.0.0.1,localhost',
      no_proxy: '127.0.0.1,localhost',
    },
  });
  if (browser.stdout) browser.stdout.on('data', appendBrowserLog);
  if (browser.stderr) browser.stderr.on('data', appendBrowserLog);
  browser.once('error', (err) => {
    browserSpawnError = err;
    appendBrowserLog(`\nspawn error: ${err.message}\n`);
  });

  const deadline = Date.now() + 20000;
  let last = null;
  for (;;) {
    if (browserSpawnError) {
      throw new Error(`could not spawn browser: ${browserSpawnError.message}`);
    }
    if (browser.exitCode !== null || browser.signalCode !== null) {
      throw new Error(`browser exited before status was ready (code ${browser.exitCode}): ${oneLine(browserLog.slice(-400))}`);
    }
    last = anoa('status');
    if (last.code === 0) return;
    if (Date.now() >= deadline) {
      throw new Error(`browser did not answer status within 20s (last exit ${last.code}: ${oneLine(last.err)} ${oneLine(browserLog.slice(-250))})`);
    }
    await sleep(250);
  }
}

async function waitForExit(child, timeoutMs = 10000) {
  if (!child) return true;
  if (child.exitCode !== null || child.signalCode !== null) return true;
  return Promise.race([
    new Promise((resolve) => child.once('exit', () => resolve(true))),
    sleep(timeoutMs).then(() => false),
  ]);
}

async function cleanup() {
  if (browser && browser.exitCode === null && browser.signalCode === null) {
    try { browser.kill('SIGKILL'); } catch { /* ignore */ }
    await waitForExit(browser, 3000);
  }
  if (userDataDir) {
    try { rmSync(userDataDir, { recursive: true, force: true }); } catch { /* ignore */ }
    userDataDir = null;
  }
  if (fixture) {
    await closeFixtureServer(fixture.child);
    fixture = null;
  }
}

// Browser command helpers used by checks.

function openHome() {
  return ok(anoa('open', `${fixture.url}/`), 'open fixture home');
}

function evalOut(expr, ...rest) {
  return ok(anoa('eval', expr, ...rest), `eval ${oneLine(expr, 80)}`).out;
}

function snapshotJson(...args) {
  const r = ok(anoa('snapshot', '-i', '--json', ...args), 'snapshot');
  let parsed;
  try {
    parsed = JSON.parse(r.out);
  } catch (err) {
    throw new Error(`snapshot --json was not JSON: ${oneLine(r.out)}`);
  }
  assert.ok(parsed && Array.isArray(parsed.elements), `snapshot JSON missing elements: ${oneLine(r.out)}`);
  return parsed;
}

function tabsJson() {
  const r = ok(anoa('tab', 'list', '--json'), 'tab list --json');
  let rows;
  try {
    rows = JSON.parse(r.out);
  } catch {
    throw new Error(`tab list --json was not JSON: ${oneLine(r.out)}`);
  }
  assert.ok(Array.isArray(rows), `tab list --json expected an array: ${oneLine(r.out)}`);
  return rows;
}

/** Leave exactly one tab (t1 when present), active. Robust against mid-test failures. */
function resetTabs() {
  const r = anoa('tab', 'list', '--json');
  if (r.code !== 0) return;
  let rows;
  try { rows = JSON.parse(r.out); } catch { return; }
  if (!Array.isArray(rows) || rows.length === 0) return;
  const keep = (rows.find((row) => row.tab === 't1') || rows[0]).tab;
  for (const row of rows) {
    if (row.tab && row.tab !== keep) anoa('tab', 'close', row.tab);
  }
  anoa('tab', 'select', keep);
}

// ---------------------------------------------------------------------------
// Browser checks (run only after the browser is up)

const browserChecks = [
  ['status reports the running browser', () => {
    const r = ok(anoa('status'), 'status');
    assert.ok(r.out.length > 0, 'status printed nothing');
    assert.match(r.out, /attached|title|url|ready|state/i, `unexpected status output: ${oneLine(r.out)}`);
  }],

  ['open loads the fixture home page', () => {
    const r = openHome();
    const combined = r.out || '';
    assert.ok(
      combined.includes(HOME_TITLE) || combined.includes(fixture.url),
      `open output did not report the fixture page: ${oneLine(combined)}`,
    );
    assert.equal(evalOut('document.title'), HOME_TITLE);
  }],

  ['wait --load succeeds on the fixture page', () => {
    openHome();
    ok(anoa('wait', '--load', '--timeout', '5000'), 'wait --load');
  }],

  ['snapshot -i --json exposes refs with role and name', () => {
    openHome();
    const snap = snapshotJson();
    const link = snap.elements.find((el) => el.role === 'link' && /Learn more/i.test(el.name || ''));
    const button = snap.elements.find((el) => el.role === 'button' && /^Go$/i.test((el.name || '').trim()));
    const textbox = snap.elements.find((el) => el.role === 'textbox');
    assert.ok(link, `no link named "Learn more" in ${oneLine(JSON.stringify(snap.elements))}`);
    assert.ok(button, `no button named "Go" in ${oneLine(JSON.stringify(snap.elements))}`);
    assert.ok(textbox, `no textbox in ${oneLine(JSON.stringify(snap.elements))}`);
    for (const el of [link, button, textbox]) {
      assert.match(el.ref, /^@e\d+$/, `bad ref ${JSON.stringify(el.ref)}`);
      assert.equal(typeof el.role, 'string');
      assert.equal(typeof el.name, 'string');
    }
    assert.ok(link.name.length > 0 && button.name.length > 0, 'refs lack accessible names');
  }],

  ['get attr reads the link href from a snapshot ref', () => {
    openHome();
    const snap = snapshotJson();
    const link = snap.elements.find((el) => el.role === 'link' && /Learn more/i.test(el.name || ''));
    assert.ok(link, 'no Learn more link in snapshot');
    const r = ok(anoa('get', 'attr', link.ref, 'href'), 'get attr href');
    assert.ok(
      r.out === '/page2' || r.out.endsWith('/page2'),
      `unexpected href: ${JSON.stringify(r.out)}`,
    );
  }],

  ['get text reads the fixture page text', () => {
    openHome();
    const r = ok(anoa('get', 'text'), 'get text');
    assert.ok(r.out.length > 20, `page text too short: ${JSON.stringify(r.out)}`);
    assert.match(r.out, /Anoa QA Home/);
    assert.match(r.out, /Learn more/);
  }],

  ['eval runs expressions in the page', () => {
    openHome();
    assert.equal(evalOut('document.title'), HOME_TITLE);
    assert.equal(evalOut('1 + 1'), '2');
  }],

  ['clicking Go sets window.__hit', () => {
    openHome();
    const snap = snapshotJson();
    const button = snap.elements.find((el) => el.role === 'button' && /^Go$/i.test((el.name || '').trim()));
    assert.ok(button, 'no Go button');
    ok(anoa('click', button.ref), 'click Go');
    assert.equal(evalOut('window.__hit'), '1');
  }],

  ['overlay click is refused naming the cover, then succeeds after removal', () => {
    openHome();
    ok(anoa('eval',
      `document.body.innerHTML = '<button id="go">Go</button>' +
       '<div id="veil" style="position:fixed;inset:0;z-index:99;background:#fff">Accept cookies</div>'; 'ok'`),
      'build overlay fixture');
    const snap = snapshotJson();
    const button = snap.elements.find((el) => el.role === 'button' && /Go/i.test(el.name || ''));
    assert.ok(button, `no button in overlay fixture: ${oneLine(JSON.stringify(snap.elements))}`);

    const blocked = anoa('click', button.ref);
    assert.equal(blocked.code, 1, `expected refusal exit 1, got ${blocked.code}: ${blocked.err || blocked.out}`);
    const blockedText = `${blocked.err}\n${blocked.out}`;
    assert.match(blockedText, /covered/i, `refusal did not explain the cover: ${oneLine(blockedText)}`);
    assert.match(blockedText, /Accept cookies/, `refusal did not name the cover: ${oneLine(blockedText)}`);

    ok(anoa('eval', "document.getElementById('veil').remove(); 'gone'"), 'remove overlay');
    ok(anoa('click', button.ref), 'click after overlay removed');
  }],

  ['fill sets an input value the page can see', () => {
    openHome();
    const snap = snapshotJson();
    const box = snap.elements.find((el) => el.role === 'textbox');
    assert.ok(box, `no textbox in snapshot: ${oneLine(JSON.stringify(snap.elements))}`);
    ok(anoa('fill', box.ref, 'hello world'), 'fill textbox');
    assert.equal(evalOut("document.getElementById('q').value"), 'hello world');
  }],

  ['stale ref fails as a missing element', () => {
    openHome();
    const r = anoa('click', '@e9999');
    assert.equal(r.code, 1, `expected exit 1, got ${r.code}: ${r.err || r.out}`);
    assert.match(`${r.err}\n${r.out}`, /no element/i);
  }],

  ['screenshot writes a PNG with a valid signature', () => {
    openHome();
    const shot = path.join(userDataDir, 'qa-screenshot.png');
    try { rmSync(shot, { force: true }); } catch { /* ignore */ }
    const r = ok(anoa('screenshot', shot), 'screenshot');
    assert.ok(r.out.includes(shot), `screenshot output did not mention ${shot}: ${oneLine(r.out)}`);
    assert.ok(existsSync(shot), `screenshot not written at ${shot}`);
    const bytes = readFileSync(shot);
    assert.ok(bytes.length >= 8, `screenshot too small: ${bytes.length} bytes`);
    const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.ok(
      bytes.subarray(0, 8).equals(signature),
      `bad PNG signature: ${bytes.subarray(0, 8).toString('hex')}`,
    );
    try { rmSync(shot, { force: true }); } catch { /* ignore */ }
  }],

  ['back and forward move through fixture history', () => {
    openHome();
    ok(anoa('open', `${fixture.url}/page2`), 'open page2');
    assert.equal(evalOut('document.title'), PAGE2_TITLE);

    ok(anoa('back'), 'back');
    assert.equal(evalOut('document.title'), HOME_TITLE);
    assert.match(evalOut('location.pathname'), /^\/$/);

    ok(anoa('forward'), 'forward');
    assert.equal(evalOut('document.title'), PAGE2_TITLE);
    assert.match(evalOut('location.pathname'), /^\/page2\/?$/);
  }],

  ['tab new prints an id, stays background, and list --json marks one active', () => {
    resetTabs();
    try {
      openHome();
      ok(anoa('eval', "document.body.innerHTML = '<h1>ALPHA</h1>'; 'ok'"), 'set t1 marker');
      const created = ok(anoa('tab', 'new'), 'tab new');
      const id = created.out.trim();
      assert.match(id, /^t[1-9]\d*$/, `tab new printed unexpected id: ${JSON.stringify(created.out)}`);

      const rows = tabsJson();
      assert.equal(rows.length, 2, `expected 2 tabs, got ${oneLine(JSON.stringify(rows))}`);
      const active = rows.filter((row) => row.active === true);
      assert.equal(active.length, 1, `expected exactly one active tab: ${oneLine(JSON.stringify(rows))}`);
      assert.equal(active[0].tab, 't1', 'tab new stole active status from t1');
      assert.equal(rows[0].tab, 't1', 'tab list does not start with the original active tab');
      assert.equal(rows[0].active, true, 'first tab list row is not the active tab');
      assert.ok(rows.some((row) => row.tab === id), `new tab ${id} missing from list`);

      assert.match(ok(anoa('get', 'text', '--tab', 't1'), 'get t1 text').out, /ALPHA/);
      ok(anoa('eval', "document.body.innerHTML = '<h1>BRAVO</h1>'; 'ok'", '--tab', id), 'set t2 marker');
      const t1Text = ok(anoa('get', 'text', '--tab', 't1'), 'get t1 text again');
      assert.match(t1Text.out, /ALPHA/);
      assert.doesNotMatch(t1Text.out, /BRAVO/, 't2 content bled into t1');
      const t2Text = ok(anoa('get', 'text', '--tab', id), 'get t2 text');
      assert.match(t2Text.out, /BRAVO/);
    } finally {
      resetTabs();
    }
  }],

  ['--tab is accepted before/after the verb, separate and joined', () => {
    resetTabs();
    try {
      openHome();
      ok(anoa('eval', "document.title = 'ALPHA'"), 'set t1 title');
      const t2 = ok(anoa('tab', 'new'), 'tab new').out.trim();
      assert.match(t2, /^t[1-9]\d*$/);
      ok(anoa('eval', "document.title = 'BRAVO'", '--tab', t2), 'set t2 title');

      const port = String(browserPort);
      const cases = [
        ['after separate', ['eval', 'document.title', '--port', port, '--tab', t2], 'BRAVO'],
        ['before separate', ['--tab', t2, '--port', port, 'eval', 'document.title'], 'BRAVO'],
        ['before joined', [`--tab=${t2}`, `--port=${port}`, 'eval', 'document.title'], 'BRAVO'],
        ['after joined', ['eval', 'document.title', `--port=${port}`, `--tab=${t2}`], 'BRAVO'],
        ['no --tab uses active', ['eval', 'document.title', '--port', port], 'ALPHA'],
      ];
      for (const [label, args, expected] of cases) {
        const r = run(args);
        assert.equal(r.code, 0, `${label} exited ${r.code}: ${r.err || r.out}`);
        assert.equal(r.out, expected, `${label}: expected ${expected}, got ${JSON.stringify(r.out)}`);
      }
    } finally {
      resetTabs();
    }
  }],

  ['named tab prints its name and works by name and by id', () => {
    resetTabs();
    try {
      openHome();
      const created = ok(anoa('tab', 'new', '--name', 'searchtab'), 'tab new --name');
      assert.equal(created.out.trim(), 'searchtab', 'named tab did not print its name');

      ok(anoa('eval', "document.title = 'NAMED'", '--tab', 'searchtab'), 'set title via name');
      assert.equal(ok(anoa('eval', 'document.title', '--tab', 'searchtab'), 'read title via name').out, 'NAMED');

      const rows = tabsJson();
      const row = rows.find((entry) => entry.name === 'searchtab');
      assert.ok(row, `named tab missing from list: ${oneLine(JSON.stringify(rows))}`);
      assert.match(row.tab, /^t[1-9]\d*$/, `named tab has bad id ${JSON.stringify(row.tab)}`);
      assert.equal(ok(anoa('eval', 'document.title', '--tab', row.tab), 'read title via id').out, 'NAMED');

      ok(anoa('tab', 'select', 'searchtab'), 'select named tab');
      const selected = tabsJson().find((entry) => entry.name === 'searchtab');
      assert.ok(selected && selected.active === true, 'named tab was not selected');
      assert.equal(ok(anoa('eval', 'document.title'), 'read active named tab title').out, 'NAMED');
    } finally {
      resetTabs();
    }
  }],

  ['a ref minted in one tab does not resolve in another', () => {
    resetTabs();
    try {
      openHome();
      ok(anoa('eval', "document.body.innerHTML = '<button id=a>click me</button>'; 'ok'"), 'build t1 button');
      const snap = snapshotJson();
      const button = snap.elements.find((el) => el.role === 'button');
      assert.ok(button, `no button in t1 snapshot: ${oneLine(JSON.stringify(snap.elements))}`);
      const ref = button.ref;

      const t2 = ok(anoa('tab', 'new'), 'tab new').out.trim();
      assert.match(t2, /^t[1-9]\d*$/);
      ok(anoa('eval', "document.body.innerHTML = '<h1>BRAVO</h1>'; 'ok'", '--tab', t2), 'build t2');

      const clicked = anoa('click', ref, '--tab', t2);
      assert.notEqual(clicked.code, 0, `ref ${ref} unexpectedly resolved in ${t2}`);
      const text = `${clicked.err}\n${clicked.out}`;
      assert.ok(
        text.includes(ref) || text.includes(ref.replace('@', '')),
        `error did not mention ${ref}: ${oneLine(text)}`,
      );
    } finally {
      resetTabs();
    }
  }],

  ['closing a non-active tab leaves the active tab alone', () => {
    resetTabs();
    try {
      openHome();
      ok(anoa('eval', "document.body.innerHTML = '<h1>ALPHA</h1>'; 'ok'"), 'set t1 marker');
      const t2 = ok(anoa('tab', 'new'), 'tab new').out.trim();
      assert.match(t2, /^t[1-9]\d*$/);
      ok(anoa('eval', "document.body.innerHTML = '<h1>BRAVO</h1>'; 'ok'", '--tab', t2), 'set t2 marker');

      ok(anoa('tab', 'close', t2), 'close non-active tab');
      const rows = tabsJson();
      assert.equal(rows.length, 1, `expected 1 tab, got ${oneLine(JSON.stringify(rows))}`);
      assert.equal(rows[0].tab, 't1');
      assert.equal(rows[0].active, true);
      assert.match(ok(anoa('get', 'text'), 'get active text').out, /ALPHA/);
    } finally {
      resetTabs();
    }
  }],

  ['closing the active tab promotes another and bare commands follow it', () => {
    resetTabs();
    try {
      openHome();
      ok(anoa('eval', "document.body.innerHTML = '<h1>ALPHA</h1>'; 'ok'"), 'set t1 marker');
      const t2 = ok(anoa('tab', 'new'), 'tab new').out.trim();
      assert.match(t2, /^t[1-9]\d*$/);
      ok(anoa('eval', "document.body.innerHTML = '<h1>BRAVO</h1>'; 'ok'", '--tab', t2), 'set t2 marker');
      ok(anoa('tab', 'select', t2), 'select t2');
      ok(anoa('tab', 'close', t2), 'close active tab');

      const rows = tabsJson();
      assert.equal(rows.length, 1, `expected 1 tab, got ${oneLine(JSON.stringify(rows))}`);
      assert.equal(rows[0].active, true, 'surviving tab is not active');
      assert.match(ok(anoa('get', 'text'), 'get active text').out, /ALPHA/);
    } finally {
      resetTabs();
    }
  }],

  ['closing the last tab is refused', () => {
    resetTabs();
    try {
      openHome();
      assert.equal(tabsJson().length, 1);
      const r = anoa('tab', 'close', 't1');
      assert.notEqual(r.code, 0, 'closing the last tab should fail');
      assert.match(`${r.err}\n${r.out}`, /only tab|last tab|cannot close/i);
      assert.equal(tabsJson().length, 1, 'last tab disappeared');
    } finally {
      resetTabs();
    }
  }],

  ['cookies set, list and clear round-trip', () => {
    openHome();
    try {
      ok(anoa('cookies', 'set', 'sid', 'abc123'), 'cookies set');
      const listed = ok(anoa('cookies'), 'cookies list');
      assert.match(listed.out, /sid=abc123/);
      ok(anoa('cookies', 'clear'), 'cookies clear');
      const after = ok(anoa('cookies'), 'cookies after clear');
      assert.doesNotMatch(after.out, /sid=abc123/);
    } finally {
      anoa('cookies', 'clear');
    }
  }],

  ['storage local set, get and clear round-trip', () => {
    openHome();
    try {
      ok(anoa('storage', 'local', 'set', 'token', 'xyz789'), 'storage local set');
      const got = ok(anoa('storage', 'local', 'token'), 'storage local get');
      assert.equal(got.out, 'xyz789');
      ok(anoa('storage', 'local', 'clear'), 'storage local clear');
      const after = ok(anoa('storage', 'local'), 'storage local list after clear');
      assert.match(after.out, /empty/i);
    } finally {
      anoa('storage', 'local', 'clear');
    }
  }],

  ['set viewport is observable in the page', () => {
    openHome();
    ok(anoa('set', 'viewport', '800', '600'), 'set viewport');
    assert.equal(evalOut('window.innerWidth'), '800');
    assert.equal(evalOut('window.innerHeight'), '600');
  }],

  ['set device iphone-14 is observable and invalid device fails', () => {
    openHome();
    const listed = ok(anoa('set', 'device'), 'set device list');
    assert.match(listed.out, /iphone-14/);
    ok(anoa('set', 'device', 'iphone-14'), 'set device iphone-14');
    assert.equal(evalOut('window.innerWidth'), '390');
    const bad = anoa('set', 'device', 'no-such-phone');
    assert.notEqual(bad.code, 0, 'invalid device unexpectedly succeeded');
    assert.match(`${bad.err}\n${bad.out}`, /no device|unknown|no-such-phone/i);
  }],

  ['set media is observable via matchMedia', () => {
    openHome();
    ok(anoa('set', 'media', 'dark'), 'set media dark');
    assert.equal(evalOut("matchMedia('(prefers-color-scheme: dark)').matches"), 'true');
    ok(anoa('set', 'media', 'light'), 'set media light');
    assert.equal(evalOut("matchMedia('(prefers-color-scheme: dark)').matches"), 'false');
  }],

  ['console logs/warns are recorded, filterable by --level, and clearable', () => {
    openHome();
    ok(anoa('console', '--clear'), 'console clear');
    ok(anoa('eval', "console.log('recorded-marker'); console.warn('warn-marker'); 'ok'"), 'emit console entries');

    const log = ok(anoa('console'), 'console list');
    assert.match(log.out, /recorded-marker/);
    assert.match(log.out, /warn-marker/);

    const warn = ok(anoa('console', '--level', 'warn'), 'console --level warn');
    assert.match(warn.out, /warn-marker/);
    assert.doesNotMatch(warn.out, /recorded-marker/);

    ok(anoa('console', '--clear'), 'console clear again');
    const cleared = ok(anoa('console'), 'console after clear');
    assert.match(cleared.out, /nothing recorded/i);
  }],

  ['errors reports a TypeError thrown from setTimeout', () => {
    openHome();
    ok(anoa('eval', "setTimeout(function(){ null.boom; }, 0); 'armed'"), 'arm throwing timeout');
    ok(anoa('wait', '--ms', '600'), 'wait for error');
    const errors = ok(anoa('errors'), 'errors');
    assert.match(errors.out, /TypeError/i, `errors did not report TypeError: ${oneLine(errors.out)}`);
  }],

  ['network reports a fetch as GET 200', () => {
    openHome();
    ok(anoa('network', '--clear'), 'network clear');
    ok(anoa('eval', "window.__fetched = 0; fetch('/page2').then(function(res){ window.__fetched = res.status; }); 'fired'"), 'fire fetch');
    ok(anoa('wait', '--fn', 'window.__fetched === 200', '--timeout', '5000'), 'wait for fetch');

    const net = ok(anoa('network'), 'network list');
    assert.match(net.out, /GET\s+200/, `network did not show GET 200: ${oneLine(net.out)}`);
    assert.match(net.out, /\/page2/, `network did not show the fetched url: ${oneLine(net.out)}`);
  }],

  ['wait --text waits for text that appears later', () => {
    openHome();
    ok(anoa('eval',
      "setTimeout(function(){ document.body.insertAdjacentHTML('beforeend', '<p id=anoa-wait-marker>anoa-wait-marker</p>'); }, 150); 'armed'"),
      'arm delayed text');
    ok(anoa('wait', '--text', 'anoa-wait-marker', '--timeout', '5000'), 'wait --text');
  }],

  ['wait --url matches the current url', () => {
    ok(anoa('open', `${fixture.url}/page2`), 'open page2');
    ok(anoa('wait', '--url', '/page2', '--timeout', '5000'), 'wait --url');
  }],

  ['wait --fn waits through a throwing expression', () => {
    openHome();
    ok(anoa('eval',
      "delete window.__late; setTimeout(function(){ window.__late = { ready: true }; }, 250); 'armed'"),
      'arm delayed fn');
    ok(anoa('wait', '--fn', 'window.__late.ready', '--timeout', '5000'), 'wait --fn');
  }],

  ['wait --ms waits the requested duration', () => {
    const started = Date.now();
    ok(anoa('wait', '--ms', '200'), 'wait --ms');
    const elapsed = Date.now() - started;
    assert.ok(elapsed >= 150, `wait --ms 200 returned after only ${elapsed}ms`);
  }],

  ['wait --selector --state hidden waits for an element to disappear', () => {
    openHome();
    ok(anoa('eval',
      "document.body.insertAdjacentHTML('beforeend', '<div id=qa-temp>temp</div>');" +
      " setTimeout(function(){ var el = document.getElementById('qa-temp'); if (el) el.remove(); }, 150); 'armed'"),
      'arm disappearing element');
    ok(anoa('wait', '--selector', '#qa-temp', '--state', 'hidden', '--timeout', '3000'), 'wait hidden');
  }],

  ['wait times out with a reason and exit 1', () => {
    openHome();
    const started = Date.now();
    const r = anoa('wait', '--text', 'definitely-not-on-this-page', '--timeout', '800');
    const elapsed = Date.now() - started;
    assert.equal(r.code, 1, `expected exit 1, got ${r.code}: ${r.err || r.out}`);
    assert.match(`${r.err}\n${r.out}`, /timed out/i);
    assert.ok(elapsed >= 600, `wait --timeout 800 returned after only ${elapsed}ms`);
  }],

  ['exec - runs a batch with comments and blank lines', () => {
    const script = [
      '# comment line',
      '',
      `open ${fixture.url}/`,
      '',
      'eval "document.title"',
      'get text',
      '',
    ].join('\n');
    const r = run(['exec', '-', '--port', String(browserPort)], { input: script });
    ok(r, 'exec -');
    assert.match(r.out, /Anoa QA Home/);
  }],

  ['exec fails fast and names the failing line', () => {
    const script = [
      `open ${fixture.url}/`,
      'click "#nothing-here"',
      'eval "\'AFTER_FAIL\'"',
      '',
    ].join('\n');
    const r = run(['exec', '-', '--port', String(browserPort)], { input: script });
    assert.equal(r.code, 1, `expected exit 1, got ${r.code}: ${r.err || r.out}`);
    assert.match(r.err, /line 2/i, `error did not name line 2: ${oneLine(r.err)}`);
    assert.ok(!r.out.includes('AFTER_FAIL'), 'exec continued after the failing line');
  }],

  ['close stops the browser and status then exits 3', async () => {
    ok(anoa('close'), 'close');
    const status = anoa('status');
    assert.equal(status.code, 3, `status after close expected exit 3, got ${status.code}: ${status.err || status.out}`);
    const exited = await waitForExit(browser, 10000);
    assert.ok(exited, 'browser process outlived close');
  }],
];

// ---------------------------------------------------------------------------
// Main

async function main() {
  if (!existsSync(BIN)) {
    await check('binary exists', () => {
      throw new Error(`not found: ${BIN}`);
    });
    for (const [name] of [...offlineChecks, ...browserChecks]) {
      skip(name, 'binary missing');
    }
    printSummary();
    process.exitCode = 1;
    return;
  }

  try {
    fixture = await startFixtureServer();
    for (const [name, fn] of offlineChecks) await check(name, fn);

    const started = await check('browser starts and answers status within 20s', launchBrowser);
    if (started) {
      for (const [name, fn] of browserChecks) await check(name, fn);
    } else {
      for (const [name] of browserChecks) skip(name, 'browser did not start');
    }
  } finally {
    await cleanup();
  }

  printSummary();
  const bad = results.some((r) => r.status !== 'PASS');
  process.exitCode = bad ? 1 : 0;
}

main().catch((err) => {
  results.push({ status: 'FAIL', name: 'harness' });
  console.log(`FAIL  harness: ${oneLine(err && (err.message || err))}`);
  printSummary();
  process.exitCode = 1;
});

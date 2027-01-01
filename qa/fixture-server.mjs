#!/usr/bin/env node
// Offline HTTP fixture server for the anoa CLI E2E harness.
//
// Runs as a separate child process so the harness's synchronous `spawnSync`
// CLI invocations never block the event loop that serves these pages.
// Prints `FIXTURE_PORT=<n>` on stdout once listening; the parent reads it,
// drives the CLI against that origin, then terminates this process.

import http from 'node:http';

const HOME_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Anoa QA Home</title>
</head>
<body>
  <h1>Anoa QA Home</h1>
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
  <title>Anoa QA Page 2</title>
</head>
<body>
  <h1>Page Two</h1>
  <p>Second fixture page.</p>
  <a href="/">Back home</a>
</body>
</html>
`;

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
  let status = 200;
  let body;
  if (pathname === '/' || pathname === '/index.html') {
    body = HOME_HTML;
  } else if (pathname === '/page2' || pathname === '/page2/') {
    body = PAGE2_HTML;
  } else {
    status = 404;
    body = '<!doctype html><title>Not found</title><h1>Not found</h1>';
  }
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(req.method === 'HEAD' ? undefined : body);
});

server.once('error', (err) => {
  process.stderr.write(`fixture-server: ${err.stack || err.message}\n`);
  process.exit(1);
});

server.listen(0, '127.0.0.1', () => {
  const { port } = server.address();
  process.stdout.write(`FIXTURE_PORT=${port}\n`);
});

function shutdown() {
  server.close(() => process.exit(0));
  // Force exit if keep-alive connections linger.
  setTimeout(() => process.exit(0), 1000).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

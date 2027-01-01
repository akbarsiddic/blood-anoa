# Security

`blood-anoa` drives a headless Chromium browser over the Chrome DevTools
Protocol (CDP). Please report security problems privately instead of opening a
public issue.

## Report

Open a private advisory at
https://github.com/akbarsiddic/blood-anoa/security/advisories/new, or email the
maintainer. Include the version (`anoa-clone --version`), your OS, and a minimal
reproduction.

## What it does and does not protect

- The browser binds to `127.0.0.1` by default. `--remote-allow-origins=*` is
  passed to Chromium so that the CDP WebSocket accepts local origins; a browser
  exposed beyond loopback (via `--bind`) has no built-in TLS or authentication
  unless you put a reverse proxy in front of it.
- `--auth-token` / `$ANOA_TOKEN` is accepted by the CLI and forwarded as a
  bearer token on discovery and the WebSocket handshake. It is a shared secret,
  not a substitute for TLS on an untrusted network.
- The project is a thin orchestrator: page content, JavaScript, and network
  traffic are executed and handled by Chromium itself. It does not sandbox the
  pages you point it at beyond what Chromium provides. Only drive pages you
  trust, and prefer ephemeral profiles (`--user-data-dir` to a fresh directory)
  for untrusted sites.
- The tool is built on [Blood](https://blood-lang.org), which is pre-alpha and
  whose ownership checker and TLS stack have [documented
  limitations](https://github.com/anomalyco/blood/blob/v0.0.30/.github/SECURITY.md).

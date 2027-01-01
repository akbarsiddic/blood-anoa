# E2E QA harness

Independent, offline end-to-end checks for the Blood clone of the `anoa` CLI.
The harness drives the real binary through argv and exit codes, using only
Node built-ins (no npm dependencies, no internet access).

## Run

```sh
node --check qa/e2e.mjs
node qa/e2e.mjs
```

The binary is resolved from `process.env.ANOA_BIN`, or from
`<repo>/anoa-clone` when the variable is unset. Build the clone binary first
(for example `blood build -o anoa-clone`).

The script prints one `PASS` / `FAIL` line per check and a final summary, and
exits non-zero if any check fails.

## What it does

- Starts an internal Node HTTP server on an ephemeral `127.0.0.1` port serving
  `/` and `/page2` fixtures. The home page has a title, `<h1>`, a
  `Learn more` link to `/page2`, a `Go` button that sets `window.__hit = 1`,
  and an `input#q`.
- Spawns the app with
  `--headless --port <freeport> --user-data-dir <mkdtemp>` and polls
  `status` until it exits `0` (20s timeout).
- Uses `eval` to build the overlay and extra-tab fixtures in place, so no
  additional fixture pages are needed.
- Cleans up the browser process, temporary user-data directory, and fixture
  server in a `finally` block on every exit path.

## Coverage

**Offline (no browser):** `help` (0), `--help` and `-h` matching grouped help,
every advertised help group, unknown help group (exit 2), `skills list`,
`skills get core` and `skills get commands`, unknown command (exit 2), and
`status` with no browser listening (exit 3).

**With browser:** status; opening the fixture; `wait --load`; `snapshot -i
--json` refs with role/name; `get attr` href via ref; `get text`; `eval`;
clicking the fixture button; overlay click refusal naming the covering
element then success after removal; `fill`; failing stale ref; screenshot with
PNG signature validation; back/forward; tab creation/id printing, active-tab
independence, `--tab` before/after and joined forms, named tabs, `tab list
--json` active marker, closing non-active/active/last tabs, cross-tab stale
ref failure; cookies and `localStorage` round-trips; viewport, `iphone-14`
device preset, invalid device, and media emulation observed via `eval`;
console log/warn/level/clear; setTimeout error recording; fetch `GET 200`
network recording; `wait` with `--text`, `--url`, `--fn`, `--ms`, `--selector
--state hidden`, and timeout; `exec -` batches with comments/blank lines and
fail-fast line numbering; and `close` stopping the browser followed by
`status` exiting 3.

## Current status

The app main entrypoint is still being integrated as the browser CLI. Until
it is wired to the core modules, a full run is expected to fail at the
browser startup / status step; that is a harness result, not a harness bug.

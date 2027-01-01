# anoa clone

A command-line browser automation tool written in [Blood](https://github.com/anomalyco/blood),
modelled after the `anoa` CLI. It launches headless Chromium and drives it over the
Chrome DevTools Protocol (CDP) — preferring Playwright's `headless_shell` build
(~40% less resident memory than full Chrome) when it is present. Every command attaches to the already-running
browser, performs one action, and exits — page state, tabs, cookies, and storage
survive between commands.

## Build

```sh
blood build -o anoa-clone
```

The binary is written to `./anoa-clone`.

## Run

Start the browser once, in the foreground (use `&` or another terminal to
background it):

```sh
./anoa-clone --headless --port 9222 --user-data-dir /tmp/anoa-profile &
```

`--headless` suppresses the window; `--port` selects the CDP port (default
`9222`); `--user-data-dir` stores the Chromium profile somewhere else. The
browser prints a startup line and stays running until closed or killed.

Then run commands against it — each command is its own process:

```sh
./anoa-clone open example.com
./anoa-clone snapshot -i
./anoa-clone click @e2
./anoa-clone fill @e3 "hello world"
./anoa-clone wait --text "Welcome"
./anoa-clone close
```

## Flags

Global flags may appear before or after the verb:

- `--port <n>` / `-p <n>` — CDP port (default `9222`)
- `--host <host>` — CDP host (default `127.0.0.1`)
- `--token <secret>` / `--auth-token <secret>` — bearer token (or `$ANOA_TOKEN`)
- `--tab <id|name>` — tab id (`t1`, `t2`, …) or name (default: active tab)
- `--json` — machine-readable output where supported

## Commands

- **Navigate** — `open <url>` (scheme optional, defaults to `https://`),
  `back`, `forward`, `reload`, `wait [--load|--selector css|--ms n|--text s|--url frag|--fn js|--network-idle] [--timeout ms] [<css> --state hidden]`
- **Inspect** — `snapshot [-i]`, `find role|text|selector <q> [--nth n]`,
  `get text|html|value|attr <target> [<name>]`, `get title|url`, `eval <js>`, `status`
- **Interact** — `click <target>`, `fill <target> <text>`, `type <text>`,
  `press <key>`, `scroll [--up|--down|--by n|--top|--bottom]`
- **Tabs** — `tab new [url] [--name n] [--isolated]`, `tab list`,
  `tab select <id|name>`, `tab close <id|name>`
- **State** — `cookies [set n v | clear]`, `storage local|session [get|set|remove|clear]`,
  `set viewport W H`, `set device [name]`, `set media dark|light`,
  `set offline on|off`, `set geo lat lng`
- **Debug** — `console [--level lvl] [--clear]`, `errors [--clear]`, `network [--clear]`
- **Capture** — `screenshot [file] [--full]`, `pdf [file]`
- **Agents** — `exec [file|-]` (batch commands; skips blank lines and `#` comments,
  stops at the first failing command naming the line), `close`, `help [group]`,
  `skills list`, `skills get core|commands`, `version`

`<target>` is an `@e` ref from `snapshot` or any CSS selector. Refs live on the
page DOM, so re-snapshot after navigation; refs never cross tabs.

## Exit codes

- `0` — command succeeded
- `1` — command failed
- `2` — usage error (unknown command, bad flag, unknown help group)
- `3` — no browser listening on the selected host/port

## Environment

- `ANOA_TOKEN` — default bearer token for attaching
- `ANOA_CHROME` — override the Chromium/Chrome binary path (the Playwright
  `headless_shell` is tried first by default, then Chromium/Chrome)

## Verify

```sh
blood check
blood test
blood lint
blood build -o anoa-clone
node qa/e2e.mjs
```

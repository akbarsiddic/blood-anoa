<h1 align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="assets/logo-dark.svg#still">
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/logo.svg#still">
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo.svg" width="440" alt="blood anoa">
  </picture>
</h1>

<p align="center"><b>A browser you drive from the command line, written in
<a href="https://blood-lang.org">Blood</a>.</b></p>

<p align="center">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT license"></a>
<a href="https://blood-lang.org"><img src="https://img.shields.io/badge/Blood-0.0.30-c4122f" alt="Blood 0.0.30"></a>
<a href="https://github.com/akbarsiddic/blood-anoa/actions/workflows/ci.yml"><img src="https://github.com/akbarsiddic/blood-anoa/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
</p>

`blood-anoa` is a re-implementation of the
[`anoa`](https://github.com/porcupine-md/anoa-browser) CLI in Blood. It launches
headless Chromium and drives it over the Chrome DevTools Protocol (CDP). Every
command attaches to the already-running browser, does one thing, and exits — so
the page, tabs, cookies and storage survive between commands. No Node, no
JavaScript build step, one native binary.

It prefers Playwright's `headless_shell` (a lighter Chromium build) and falls
back to any Chrome-family binary it can find. See
[SECURITY.md](SECURITY.md) for the trust model.

## Quick start

```sh
# prerequisites: Blood 0.0.30, clang, and a Chromium-family browser
blood build -o anoa-clone

# start the browser once, leave it running
./anoa-clone --headless --port 9222 --user-data-dir /tmp/anoa-profile &

# then one command per action
./anoa-clone open wikipedia.org
./anoa-clone snapshot -i
./anoa-clone fill @e3 "anoa dwarf buffalo"
./anoa-clone click @e4
./anoa-clone get title
./anoa-clone close
```

Searching Wikipedia, live:

```console
$ ./anoa-clone open https://en.wikipedia.org/wiki/Main_Page
Wikipedia, the free encyclopedia
https://en.wikipedia.org/wiki/Main_Page

$ ./anoa-clone snapshot -i
  @e1  link     Jump to content
  @e3  textbox  Search Wikipedia
  @e4  button   Search
  ...

$ ./anoa-clone fill @e3 "anoa dwarf buffalo" && ./anoa-clone click @e4
$ ./anoa-clone get title
anoa dwarf buffalo - Search results - Wikipedia
```

## Commands

Every command takes `--port`, `--host`, `--token` (or `$ANOA_TOKEN`),
`--tab <id|name>` and `--json`; global flags may appear before or after the
verb. `<target>` is an `@e` ref from `snapshot` or any CSS selector.

| Group | Commands |
| --- | --- |
| Navigate | `open <url>`, `back`, `forward`, `reload`, `wait [--load\|--selector css\|--ms n\|--text s\|--url frag\|--fn js\|--network-idle] [--timeout ms] [<css> --state hidden]` |
| Inspect | `snapshot [-i]`, `find role\|text\|selector <q> [--nth n]`, `get text\|html\|value\|attr <target> [<name>]`, `get title\|url`, `eval <js>`, `status` |
| Interact | `click <target>`, `fill <target> <text>`, `type <text>`, `press <key>`, `scroll [--up\|--down\|--by n\|--top\|--bottom]` |
| Tabs | `tab new [url] [--name n] [--isolated]`, `tab list`, `tab select <id\|name>`, `tab close <id\|name>` |
| State | `cookies [set n v \| clear]`, `storage local\|session [get\|set\|remove\|clear]`, `set viewport W H`, `set device [name]`, `set media dark\|light`, `set offline on\|off`, `set geo lat lng` |
| Debug | `console [--level lvl] [--clear]`, `errors [--clear]`, `network [--clear]` |
| Capture | `screenshot [file] [--full]`, `pdf [file]` |
| Agents | `exec [file\|-]`, `close`, `help [group]`, `skills list`, `skills get core\|commands`, `version` |

Exit codes: `0` ok, `1` command failed, `2` usage error, `3` no browser listening.

## Install

Build from source, or run the checked-in build:

```sh
git clone https://github.com/akbarsiddic/blood-anoa
cd blood-anoa
blood build -o anoa-clone        # needs clang; `blood build` fetches the 0.0.30 toolchain
```

The browser is located automatically in this order: `$ANOA_CHROME`, the
Playwright cache, then `/usr/bin/chromium`, `/usr/bin/chromium-browser`,
`/usr/bin/google-chrome`, `/usr/bin/google-chrome-stable`, and a few others.
Set `$ANOA_CHROME` when your browser lives elsewhere.

## Development

```sh
blood check
blood test
blood lint
blood build -o anoa-clone
node qa/e2e.mjs       # end-to-end, needs a real Chromium
```

`qa/benchmark.mjs` compares the Blood clone against the upstream C++ `anoa`;
the results are rendered by `qa/benchmark-report.html`.

## License

MIT — see [LICENSE](LICENSE). The CLI contract and injected page helper are
adapted from [`anoa`](https://github.com/porcupine-md/anoa-browser) (MIT); see
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

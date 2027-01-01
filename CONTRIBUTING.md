# Contributing

`blood-anoa` is a single-developer re-implementation of the `anoa` CLI in
Blood. It is intentionally small: one binary, one command per action, no
JavaScript build step.

Contributions are welcome, but please open an issue first to discuss anything
larger than a typo or a bug fix — the project has a deliberately narrow scope.

## Setup

- [Blood](https://blood-lang.org) 0.0.30 (pinned in `package.blood`)
- A Chromium-family browser. The launcher finds one automatically
  (`$ANOA_CHROME`, the Playwright cache, then `/usr/bin/chromium`,
  `/usr/bin/google-chrome`, …). On Linux you need `clang` to build native code.

```sh
git clone https://github.com/akbarsiddic/blood-anoa
cd blood-anoa
blood check
blood test
blood lint
blood build -o anoa-clone
node qa/e2e.mjs   # end-to-end, needs a real Chromium
```

## Layout

| Path | What it is |
| --- | --- |
| `main.blood`, `cli.blood` | CLI entrypoint and command dispatch |
| `cdp.blood` | Chrome DevTools Protocol client (WebSocket) |
| `browser.blood` | Chromium launcher and readiness polling |
| `state.blood` | per-port tab state (t1, t2, names, active) |
| `json_util.blood`, `page_script.blood`, `help_text.blood` | helpers |
| `*_tests.blood` | unit tests |
| `qa/` | end-to-end harness and clone-vs-upstream benchmark |

Write Blood, not shell/Python, for anything that ships. Keep tests as sibling
`*_tests.blood` files. Run `blood check`, `blood test` and `blood lint` before
committing.

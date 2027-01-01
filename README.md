# anoa clone

A static clone of <https://anoa.jonggrang.dev/> served by a small HTTP server written in [Blood](https://github.com/anomalyco/blood).

The original page HTML, documentation page, stylesheet, images, and client-side interaction behavior are mirrored in `site/`. The Blood server adds no framework or JavaScript build step: it serves the static site with HTTP conditional requests, byte ranges, MIME types, and the same redirects and fallback behavior as the original deployment.

## Run

From this directory:

```sh
blood run -- --port 8080
```

Or build a standalone binary:

```sh
blood build -o anoa_clone
./anoa_clone --port 8080
```

The server listens on `127.0.0.1` and prints the URL at startup. The port can also be selected with `-p N`, `--port=N`, or the `PORT` environment variable (default `8080`).

Open <http://127.0.0.1:8080/> for the homepage and <http://127.0.0.1:8080/docs> for the documentation page.

## Routes

- `/` — homepage
- `/docs` — install and CLI reference (mirrors the upstream `/docs` page)
- `/docs.html`, `/docs/`, `/index.html` — `308` redirects matching upstream
- `/style.css`, `/images/*`, `/cdn-cgi/*` — static assets
- `/install.sh` — `302` redirect to the upstream raw install script
- unknown paths — SPA fallback to the homepage, matching upstream
- path traversal segments — refused with `404`

## Verify

```sh
blood check
blood test
blood lint
blood build -o anoa_clone
```

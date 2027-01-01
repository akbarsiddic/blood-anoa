# UI/UX Review Report (ui-ux-review) — anoa clone

```markdown
# UI/UX Review — `/` and `/docs` @ e635ab70fcf542c5b804fb879e20c74385c1b203

**Verdict:** PASS
**Reviewed tree:** `e635ab70fcf542c5b804fb879e20c74385c1b203` (`main`, initial clone commit; review document added in the following commit)
**Intent (ASSUMED INTENT):** first the headline “A browser that takes commands.” / second the install command and primary CTA / third the mascot illustration and feature sections.
**Viewports shot:** 320 / 375 / 768 / 1280 (+ dark scheme at 1280; `/docs` at 320)
**Tools:** T3 preview Chromium (headless, DPR 2), `preview_evaluate` computed-style/rect/contrast probes, `curl` route checks, Blood 0.0.30 `check`/`test`/`lint`/`build`; contrast computed from `getComputedStyle` RGB values with WCAG relative-luminance formula.
**Implementer claims re-measured (≥3):**
1. Homepage and docs are served by Blood and match upstream assets → reproduced local `/` HTML 15,449 bytes and `/docs` HTML 45,616 bytes, mascot 1024×1024 loaded, local screenshots visually match upstream @1280 (agree).
2. Responsive layout reflows without page-level horizontal scroll → reproduced home `scrollWidth == innerWidth` at 320/375/768/1280 and docs at 320 (agree).
3. Server preserves upstream routing behavior → reproduced `/` 200, `/docs` 200, `/docs.html` 308 → `/docs`, `/index.html` 308 → `/`, `/install.sh` 302 → upstream raw script, `/nope` 200 homepage fallback, traversal 404 (agree).
4. Blood checks pass → reproduced `blood check` ok, `blood test` 4 passed / 0 failed, `blood lint` 0 findings, `blood build` ok (agree).

## Scores (0–5, thresholds in rubric.md)

| ID | Dimension | Score | Threshold | Pass? | Evidence (one line each) |
|----|-----------|-------|-----------|-------|--------------------------|
| A | Hierarchy & first impression | 5 | ≥ 4 | yes | One H1; @1280 read order H1 → install command/CTA → mascot; @375 order preserved. |
| B | Typography | 4 | ≥ 4 | yes | Two families (system sans + monospace); body 16.5px at all widths; h1 58/41.47/34px; several small caption sizes are consistent with the upstream design. |
| C | Layout & spacing | 5 | ≥ 4 | yes | 24px page gutter, x=104 content edge @1280, 64px section rhythm, 57px sticky nav; zero horizontal page overflow at 320–1280. |
| D | Colour & contrast | 5 | ≥ 4 + 0 S1/S2 | yes | Light ratios 5.0–16.07; dark ratios 5.59–15.83; accent reserved for interactive/eyebrow hierarchy. |
| E | Interaction & states | 4 | ≥ 4 + focus ok | yes | 25/25 links/buttons focusable; focus outline `rgb(63,122,42) solid 2px` offset 3px, 0% occluded by nav; install tabs switch correctly. |
| F | Motion | 5 | ≥ 3 | yes | Only smooth scrolling; stylesheet has `prefers-reduced-motion: reduce` rule disabling smooth scroll, animation, transition. |
| G | Accessibility beyond colour | 4 | ≥ 4 | yes | Logical H1→H2→H3 outline, landmarks, alt text on content images, 320px reflow clean, targets pass 24px spacing/inline exceptions. |
| H | Craft & consistency | 5 | ≥ 4 | yes | Clean console, no failed network requests, all images loaded, title/favicon present, no placeholders/TODOs. |
| I | Content credibility | 5 | ≥ 4 | yes | All copy is verbatim from the upstream site; no metrics, testimonials, or claims invented for this clone. |
| J | Distinctiveness | 5 | ≥ 3 | yes | Identity carrier preserved: anoa mascot illustration, warm green/brown palette, terminal-block visual language. |

## Hierarchy read (real-size screenshots, in order)

- Intended: first headline, second install command + primary CTA, third mascot and supporting feature sections.
- Observed @1280: first H1 “A browser that takes commands.”, second terminal install command + green “Install it” CTA, third mascot/feature grid (match? yes)
- Observed @375: first H1, second lede + wrapped install command, third stacked CTAs + mascot below hero (match? yes)
- Screenshot paths: 1280 `/home/ubuntu/.t3/userdata/browser-artifacts/browser-screenshot-localhost-mychx4pg-67a2c63b.png`; 768 `/home/ubuntu/.t3/userdata/browser-artifacts/browser-screenshot-localhost-mychylyj-a3edcf8c.png`; 375 `/home/ubuntu/.t3/userdata/browser-artifacts/browser-screenshot-localhost-mychy7mj-ad970b30.png`; 320 `/home/ubuntu/.t3/userdata/browser-artifacts/browser-screenshot-localhost-mychyf0a-4ce4ece7.png`; docs 320 `/home/ubuntu/.t3/userdata/browser-artifacts/browser-screenshot-localhost-mychywr7-0c1f3749.png`; dark 1280 `/home/ubuntu/.t3/userdata/browser-artifacts/browser-screenshot-localhost-mychzr2k-6ba04ba5.png`.

## DEFECTS (measurable only — Observation → Impact → Direction)

None. No S1/S2/S3 defects were measured.

## JUDGEMENTS (opinion — labelled, never blocking above S3)

None.

## Not evaluated (with why)

- True touch-device interaction and iOS Safari behavior — no physical device lab in this environment.
- Screen-reader announcement pass — no assistive technology run; heading/alt/label DOM checks only.
- OS-level reduced-motion toggle — stylesheet rule verified statically, not emulated in the browser session.
- 200% browser zoom — not run; 320px reflow and computed typography were measured instead.
- Clipboard success state under headless — `navigator.clipboard` is permission-gated in headless preview; the button uses the unchanged upstream script and tab switching was verified.
- Full 24-stop keyboard traversal — representative focus visibility, focus style, occlusion, and focusable count were measured instead.

## Measurements appendix (numbers, not adjectives)

- Type: body 16.5px / line-height 27.225px; h1 58px @1280, 41.472px @768, 34px @375/@320; lede 19.5px / 30.225px; eyebrow/nav copy 12px/14.5px; two font families (system sans + system monospace).
- Gutters rhythm: page gutter 24px; content x=104px @1280; nav height 57px; section padding 64px; home scroll height 6,668px @1280.
- Contrast: light body 16.07, lede 9.79, eyebrow 5.0, CTA 5.21, grid/footer muted 5.66, terminal 13.82; dark body 15.83, lede 10.99, eyebrow 8.5, CTA 7.93, grid muted 5.59, terminal 15.25.
- Targets: 25 focusable links/buttons; CTA 110.3×46.8px, copy 51×28px, nav links 31.4–67.6×23.9px (24px spacing exception), inline links (inline exception).
- Focus: nav link focused via Tab showed `outline: rgb(63, 122, 42) solid 2px`, `outline-offset: 3px`, rect top 442.6px vs nav bottom 57px → 0% occluded.
- Overflow: home 320→320, 375→375, 768→768, 1280→1280 (`scrollWidth == innerWidth`); docs 320→320; 28 docs code blocks scroll internally, not the page.
- Console/network: clean (no console errors, no failed network requests, all images complete/naturalWidth > 0).
- Reflow/resize: 320px home and docs clean; 375/768/1280 home clean; 200% zoom not evaluated.
- Blood verification: `blood check` ok; `blood test` listed 0 / picked 4 / executed 3 / passed 4 / failed 0 / refused 0; `blood lint` 0 findings; `blood build --dev` ok.

## Handoff

**UX review:** PASS — no open S1/S2/S3 findings.
**Needs decision (policy/taste, not defects):** none.
**Follow-ups (S3/S4 log):** none.
```

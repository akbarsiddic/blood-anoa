# Third-party notices

`blood-anoa` is a re-implementation of the `anoa` browser-automation CLI in the
Blood language. It reuses concepts, the command contract, and the injected
page-helper JavaScript from the original project.

## anoa

- **Project:** https://github.com/porcupine-md/anoa-browser
- **License:** MIT
- **Copyright:** Copyright (c) 2026 Eka Tresna Irawan &lt;anak10thn@gmail.com&gt;

The CLI command surface, the `@eN` reference model, the hit-tested `click`, and
the `window.__anoa` page helper in `page_script.blood` are adapted from anoa's
`src/agent/*` (MIT).

## Blood

- **Project:** https://github.com/anomalyco/blood
- **License:** MIT
- **Copyright:** Copyright (c) Anomaly and Blood contributors

The compiler, standard library, and first-party packages (`http`, `tls`) that
`blood-anoa` builds on are from the Blood repository.

---

All files in this repository are MIT licensed (see `LICENSE`) unless noted
otherwise in this file.

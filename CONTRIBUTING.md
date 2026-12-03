# Contributing

This project is a single-file Home Assistant card. `dist/glass-sensor-card.js`
is the source of truth and is shipped as-is via HACS. There is no build step and
there are no dependencies; please keep it that way.

## JavaScript style

Plain browser JavaScript that runs without transpiling: ES2015 `class` for the
custom elements, `var` and `function` everywhere else. No `let`/`const`, arrow
functions or imports. Escape everything that goes into `innerHTML`.

## Before you push

```sh
node --check dist/glass-sensor-card.js
node test/smoke.js
node scripts/external-urls.mjs
```

## Pull requests

1. Branch from `main`, one logical change per pull request. Never push to `main`.
2. Fill in the pull request template.
3. These checks must be green: HACS validation, JavaScript syntax, Smoke test,
   Third-party URL scan, CodeQL.
4. The maintainer merges.

## Releases

Releases are tag-driven and made by the maintainer: pushing a `vX.Y.Z` tag runs
the `Release` workflow, which re-runs the checks and publishes the card and
`LICENSE`. Versions exist only in tags; do not add a version
number to `dist/`.

## Security

Do not report vulnerabilities in public issues; see [SECURITY.md](SECURITY.md).

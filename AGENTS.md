# AGENTS.md — Guide for AI agents

This file tells coding agents (including the one that wrote it) how to work safely and consistently on the Glass Sensor Card project.

## Project shape

- **Single-file card**: `dist/glass-sensor-card.js` is the entire product. There is no build step and no transpilation.
- **HACS plugin**: users install the card via HACS or by copying `dist/glass-sensor-card.js` to `config/www/`.
- **Test**: `test/smoke.js` runs a mocked DOM/Home Assistant smoke test in Node.js.
- **Demo**: `demo/index.html` renders the card without Home Assistant; `docs/screenshot.png` is a capture of it.
- **Metadata**: `hacs.json`, `README.md`, `LICENSE`.
- **Workflows**: `validate.yml` and `security.yml` (PR and `main` gates) and `release.yml` (tag-triggered release), all in `.github/workflows/`.

## What to change

- **Always edit only `dist/glass-sensor-card.js`** for code changes.
- **Keep the file a single IIFE** and follow the code style below.
- **Update `README.md`** if config options, supported entities, or installation steps change.
- **Update `hacs.json`** only if the minimum Home Assistant version or card metadata changes.
- **Add/update `test/smoke.js`** if you add or change user-facing behavior that can be checked in a headless mock.

## Code style

Plain browser JavaScript that runs without transpiling: ES2015 `class` for the
custom elements, `var` and `function` everywhere else. No `let`/`const`, arrow
functions or imports. Escape everything that goes into `innerHTML` (use `esc()`).

## What never to do

- Do not add a build step (Rollup, Vite, Webpack, TypeScript, etc.). The project intentionally ships a single hand-edited JavaScript file.
- Do not add `package.json` or npm dependencies unless there is a very clear reason — this card has zero runtime dependencies.
- Do not commit a broken `dist/glass-sensor-card.js`.
- Do not bump version numbers inside `dist/`. Versions only exist in Git tags (`vX.Y.Z`).
- Do not ignore CI failures or suggest merging with a red check.

## Before committing any code change

Run these locally and make sure all pass:

```bash
node --check dist/glass-sensor-card.js
node test/smoke.js
node scripts/external-urls.mjs
```

If any fails, fix the code before committing. Do not add `--no-verify` or bypass checks.

## Commit style

- Imperative, short subject line (~72 chars), no trailing period.
- Body explains *why*, not *what*.
- Include the version in parentheses only when the commit itself is the release bump reason, e.g. `Fill grid slot in collapsed state (v1.0.2)`.
- One logical change per commit.

## CI

- `Validate`: HACS validation, JavaScript syntax, Smoke test.
- `Security`: Third-party URL scan, CodeQL.
- `gitleaks`: secret scan on pull requests and `main`.
- `Release`: tag-triggered checks and publish.
- Actions are locked to commit SHAs in `.github/workflows/actions.lock`; `uses:` lines carry version tags. After changing a workflow, run `gh actions-lock` and commit the result. Never edit the lockfile by hand. Dependabot updates it weekly.
  All workflows use the same Node LTS version.

## Git workflow

- Never push to `main`. Work on a branch and open a pull request.
- Agents never merge, tag or release; the maintainer does.

## Pull requests

- Branch from `main`, one PR per change.
- Fill in `.github/pull_request_template.md`.
- All checks must be green before the maintainer merges.

## Releases

Releases are **tag-driven**, not manual, and only the maintainer makes them:

1. Merge the work through a pull request. Versions exist only in tags; do not add a version
   number to `dist/`.
2. After the merge, the maintainer pushes the tag: `git tag vX.Y.Z && git push origin vX.Y.Z`.
3. The `Release` workflow runs the checks (syntax, smoke test, HACS validation) and publishes a
   GitHub release with `dist/glass-sensor-card.js` + `LICENSE`. HACS picks up the new tag.

`main` is release-ready at all times.

## Testing changes

- `node --check dist/glass-sensor-card.js` catches syntax errors.
- `node test/smoke.js` exercises rendering, config handling, unavailable states, thresholds, more-info and the editor form.
- The only fully authoritative test is a real Home Assistant dashboard. After passing local checks, mention that the user should verify in HA.

## Style and patterns

- Keep the existing visual language: liquid glass (`glass` class), rounded corners, soft glows, `Space Grotesk` font by default.
- CSS lives in a single string inside the JavaScript file (`var CSS = ...`).
- Use `id="..."` + `this._$('...')` for DOM references.
- Event handlers attached in `_build()` should call `e.stopPropagation()` when appropriate and dispatch haptic events.
- Use the helper functions already in the file (`esc`, `num`, `st`, `clamp`, `rgb`, etc.).
- Colour-code a reading only when there is a documented threshold, and cite it in `README.md`.

## External resources

The card optionally loads a Google Font (`fonts.googleapis.com`, which uses `fonts.gstatic.com`). The demo page also loads the MDI webfont from `cdn.jsdelivr.net`. `scripts/external-urls.mjs` fails CI on any origin not in its allowlist. Only extend the allowlist with the maintainer's approval. The script is shared with `renewelches/glass-calendar-card` and `renewelches/glass-light-card`; only the allowlist is repo-specific.

## Common pitfalls

- **HACS validation**: the repository must have topics set and a description; `README.md` should contain images (badges count).
- **Re-running workflows**: after fixing repo settings (e.g. topics), a failed HACS job can be re-run from the Actions tab; no code push is needed.

## Useful commands

```bash
# Validate
node --check dist/glass-sensor-card.js
node test/smoke.js
node scripts/external-urls.mjs
```

When in doubt, mirror the conventions of the sibling project `renewelches/glass-calendar-card`.

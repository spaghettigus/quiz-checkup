# Design & Tradeoffs

Why each boundary sits where it does, what it costs, and what the app deliberately skips.

## 1. Zero-Server Privacy, Enforced by the Browser

Teachers are right to be skeptical of pasting student answers into a web form. Rather than asking anyone to trust a
privacy policy, the site removes the server and locks down the page:

- Static output only — no backend, no database, no login, no analytics, and no external font or CDN requests.
- `astro.config.mjs` emits a Content Security Policy with `default-src 'self'`, `connect-src 'none'`, `form-action 'none'`,
  `object-src 'none'`, and SHA-256 hashes for scripts and stylesheets with zero `'unsafe-inline'`.
- `tests/e2e/checkup.spec.ts` checks both the passive guarantee (zero network requests after load) and the active one
  (a `fetch('https://example.com/')` call inside the page is blocked by `connect-src 'none'`).
- `src/engine/csvParser.ts` ignores common student-identifier and LMS metadata headers (`Timestamp`, `Student Name`,
  `First and Last Name`, `Email`, `SIS ID`, Google Forms `[Score]` / `[Feedback]`, Canvas `n correct` / `n incorrect`
  and per-question point columns) before building the response matrix, and the UI lets the teacher inspect and toggle
  every column directly in case an export uses an unfamiliar header.

## 2. Two Frameworks Behind One Engine — Honest Tradeoff

One framework would do here. I built the Before Class workbench in **React 19** (`client:load`) and the After Class
workbench in **Svelte 5** (`client:idle`) inside an **Astro 7** static shell to demonstrate one pure-TypeScript engine
(`src/engine/`) running cleanly behind two different UI runtimes without leaking framework code into the domain logic.

That choice has real costs:

- Both islands hydrate on every page visit (`client:load` + `client:idle`), adding a second runtime to the download.
- The painted die component is duplicated three times (`DiceBadge.astro`, `DiceSvg.tsx`, `DiceSvg.svelte`) over one
  shared geometry module (`src/geometry/dice.ts`, where `d6` is 3D-projected and `d4`/`d20` are 2D faceted silhouettes).
- Measured build output (`dist/`):
  - HTML: `114.1 KB` (`14.7 KB` gzipped)
  - JavaScript (Astro + React 19 + Svelte 5 + engine): `350.4 KB` (`117.1 KB` gzipped)
  - CSS: `30.4 KB` (`5.7 KB` gzipped)
  - Self-hosted fonts (`src/assets/fonts/`, 10 OFL WOFF2 files; see `OFL.txt`): `521.3 KB` total on disk

In a single-team product I would pick one UI framework and save roughly half the JS bundle.

## 3. Pure CSS & Strict CSP

Runtime charting and styling libraries frequently inject inline `style=""` attributes, which break strict
`style-src 'self'` CSP without `'unsafe-inline'`.

- All visual tokens (7-shade ramps, 10-shade neutral canvas, paper stock `#fdf6eb`, fluid `clamp()` scales, and 3.5px
  inward gradient rings) live in five CSS files under `src/styles/`.
- Dynamic bars and scatter plots use SVG geometry and CSS classes instead of inline styles. `scripts/check_css.mjs`
  fails CI on any inline `style=` attribute, Svelte `style:` directive, or off-token hex color.
- Buttons, tabs, answer-key `<select>` controls, and the file-input `<label>` are tested at `≥ 48×48px` in Playwright
  across desktop and mobile. Dense scatter-plot points are smaller on a phone screen, so every point maps 1:1 to a
  full-width 48px-tall item card right beside the chart.

## 4. Shared Engine Contract & Input Boundary

The math and quotation checks under `src/engine/` pass all **192 shared test vectors** (`146` `math_verify` + `46`
`grounding`) vendored from `assessment-evals` commit `e760e4fd69c60fb198d0c85756de702e50e78f77` (2026-12-22):

- **Whole-stem accounting:** The math checker itself only reads explicit `(relation, given, options, key)` claims. The
  plain-text auto-detector (`src/engine/quizParser.ts`) sits in front of it and only fires when the entire stem is a
  clean arithmetic, factoring, reduction, or equation prompt. Anything with extra conditions (`If x = 4...`), function
  notation (`f(3)`), absolute-value bars (`|3 - 8|`), units, or prose context returns `null` rather than guessing a
  fragment and flagging a valid answer key wrong.
- **Substitution, not solving:** Per the `math_verify` spec, `solution` checks candidate values by exact substitution.
  An incomplete root (`x = 4` for `x^2 - 16 = 0`) is rejected only when a fuller solution (`x = ±4`) appears in another
  option.
- **Code-point indexing & browser SHA-256:** Quotation spans count Unicode code points, and `PassageHighlighter.tsx`
  splits passages with `Array.from(passage)` so emoji and supplementary characters stay aligned without UTF-16 offset
  drift. `src/engine/sha256.ts` implements FIPS 180-4 SHA-256 in pure TypeScript so `grounding.resolve()` matches the
  shared vectors without `node:crypto` (the live UI calls `verify()` directly).
- **Mutation check (`scripts/break_checks.mjs`):** Runs the unmodified Vitest suite first as a passing baseline, then
  plants 9 targeted faults one at a time and restores each file by SHA-256 checksum (including on `SIGINT`/`SIGTERM`).

## 5. Classical Item Analysis & Psychometric Limits

`src/engine/itemAnalysis.ts` ports `assessment-evals`'s Python `item_analysis` module to TypeScript:

- **Corrected item-total correlation:** Each item is correlated against the sum of the _other_ items (`rest-total`) so
  short 5–10 item quizzes do not artificially inflate discrimination.
- **Row-order-invariant splits:** `optionBreakdown` picks a cutoff between distinct rest-of-quiz scores closest to `n/2`
  without splitting tied students across halves, so shuffling student rows never changes `Top` / `Bot` counts.
- **Suspect-key rule & keyless CSVs:** Another option is flagged only when strictly more students picked it than the
  marked key _and_ its correlation with rest-of-quiz scores is at least as high as the key's. When a CSV has no `KEY`
  row, defaulting keys to the most popular answer makes that condition impossible by definition, so the UI pauses the
  suspect-key check until the teacher confirms or edits the answer key.
- **LSAT-1000 verification:** `tests/engine/itemAnalysis.test.ts` and the live **LSAT-1000** view check the 1,000-row
  dataset from Rizopoulos (2006, pp. 5–6): difficulties and total-score distribution match published figures,
  uncorrected item-total correlations match after the `sqrt((n-1)/n)` adjustment, Cronbach's alpha matches `0.295`
  derived from the published score totals, and corrected correlations drop below `0.20` once each item is removed from
  its own total.

## 6. Out of Scope

- Calling a model to rewrite questions (**Copy Fix Prompt** formats deterministic findings for any chat model a teacher
  already uses).
- Item Response Theory (2PL/3PL), which needs larger sample sizes than a single classroom.
- Parsing PDFs, Word files, or QTI XML packages.

# Design & Tradeoffs

This note explains the architectural choices behind Quiz Checkup, why each boundary sits where it does, and what the
tool deliberately leaves out.

## 1. Zero-Server Privacy by Construction

Teachers often hesitate to paste student grades or classroom quiz exports into web tools, even when a privacy policy
promises deletion. A static site eliminates the policy question altogether:

- The app has no API server, no database, no auth, no analytics script, and no third-party font or CDN requests.
- `src/engine/csvParser.ts` detects and strips student identifier columns (`Timestamp`, `Student Name`, `Email`,
  `Student ID`, `SIS ID`, `Section`, `Username`, `Score`, and similar LMS headers) in memory before constructing the
  anonymous numeric response matrix.
- `tests/e2e/checkup.spec.ts` attaches a Playwright `request` listener and fails if any network request fires after
  initial page load, or if any non-local resource loads on startup.

## 2. Astro 7 Islands Split (Astro + React 19 + Svelte 5)

Each workbench has a different interaction profile, and Astro's island model lets each run only what it needs:

- **Astro static shell:** Renders the header, 3D projected SVG polyhedra, methodology cards, footer, and lightweight
  tab switching with minimal script weight.
- **React 19 (`BeforeClassBench`, `client:load`):** Manages multi-field controlled text inputs, derived per-question
  audits, inline claim overrides, and segmented passage highlighting without mutating source text.
- **Svelte 5 (`AfterClassAutopsy`, `client:idle`):** Deferred until idle because it sits in the inactive tab on initial
  load. Fine-grained runes (`$state`, `$derived`) re-compute classical item analysis, Cronbach's alpha deltas, and SVG
  scatter-plot label placements instantaneously when a teacher clicks **Test Option as key** or edits a dropdown.

Both islands import the same framework-agnostic TypeScript modules under `src/engine/`.

## 3. Pure CSS & Strict SHA-256 Content Security Policy

Astro 7's built-in CSP emits SHA-256 hashes for every script and stylesheet block in the generated HTML with no
`'unsafe-inline'` directive:

- **No Tailwind or CSS-in-JS:** Every surface, color family (7-shade ramps plus 10-shade neutral canvas), fluid
  `clamp()` type scale, and tactile border ring is authored in five small CSS files under `src/styles/`.
- **No inline `style=""` attributes:** Dynamic bar widths, SVG polyhedra, and scatter-plot positions use SVG attributes
  and semantic CSS classes rather than runtime `style` mutations, so strict `style-src 'self'` holds even during live
  edits.
- **Automated enforcement:** `scripts/check_css.mjs` fails CI if any source file introduces an inline `style=`, a
  Tailwind utility class, or a raw hex color outside `src/styles/tokens.css`.
- **Self-hosted fonts:** All 10 OFL WOFF2 font files (`Philosopher`, `Averia Serif Libre`, `CrimsonPro`, `SpaceMono`)
  are bundled as local Vite assets so sub-path deployments (such as `/quiz-checkup/` on GitHub Pages) resolve without
  external requests.

## 4. Deterministic Engine & Shared Contract

The math and quotation checks under `src/engine/` follow the specification and 202 shared test vectors from
`assessment-evals`:

- **Browser-safe hashing:** `src/engine/sha256.ts` implements FIPS 180-4 SHA-256 in pure TypeScript with zero `node:crypto`
  dependency so `grounding` produces identical content digests in the browser and in Node.
- **Skip rather than guess:** Any math string the parser does not cover (radicals, units, word problems, oversized
  expressions) returns `skipped` with an explicit reason instead of a false `rejected`.
- **Exact Unicode code-point spans:** Quotation offsets are counted in Unicode code points (matching Python and Rust),
  and `PassageHighlighter.tsx` splits the passage with `Array.from(passage)` to slice code points directly, so passages
  containing emoji or supplementary characters highlight the exact span without UTF-16 offset drift.
- **Mutation verification:** `scripts/break_checks.mjs` temporarily plants 8 real bugs (allowing a second correct
  option, dropping the stem check, disabling typography folding, dropping word boundaries, dropping the length-cue gap
  guard, leaving an item inside its own rest-total, removing the strong-student fit check on suspect keys, and failing
  to strip PII columns) and verifies that Vitest catches every single one.

## 5. Psychometric Limits

Classical item analysis is useful only when read with its statistical limits in mind:

- **Corrected item-total correlation:** Each item's score is correlated with the sum of the _other_ items (`rest-total`),
  not the total including itself. Including the item inflates discrimination, especially on short 5–10 question quizzes.
- **Suspect-key rule:** An alternative option is flagged only when strictly more students selected it than the marked
  key _and_ its point-biserial correlation with rest-of-quiz scores is at least as strong as the marked key's.
- **Small classes and hard quizzes:** With 30 students on a typical 10-item quiz, this rule catches most wrong keys with
  few false alarms. On a hard quiz where a tempting misconception draws half of guesses, student responses alone cannot
  separate a wrong key from a hard question. The UI shows sample-size guidance beside the autopsy list for this reason.
- **Published benchmark:** `tests/engine/itemAnalysis.test.ts` and the live **LSAT-1000** button verify difficulty,
  corrected discrimination, and Cronbach's alpha against the 1,000-respondent LSAT table published in Rizopoulos (2006).

## 6. Out of Scope

- Calling an LLM to rewrite questions automatically (instead, **Copy Fix Prompt** formats every deterministic finding so
  a teacher can paste it into any model they already use).
- Item Response Theory (2PL/3PL) parameter estimation, which requires much larger sample sizes than a single classroom.
- Parsing PDFs, Word documents, or QTI XML packages directly (plain text and CSV/TSV copy-paste keep the parser small,
  inspectable, and dependency-free).

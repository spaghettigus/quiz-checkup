# Quiz Checkup

[![ci](https://github.com/spaghettigus/quiz-checkup/actions/workflows/ci.yml/badge.svg)](https://github.com/spaghettigus/quiz-checkup/actions/workflows/ci.yml)

**Live demo:** <https://spaghettigus.github.io/quiz-checkup/>

A browser-only quiz inspector for teachers. Paste a draft multiple-choice quiz before class to catch wrong math keys,
fabricated reading quotes, and item-writing cues. After students take the quiz, drop a response CSV from Google Forms,
Canvas, or Schoology to see which questions separated well, whether an answer key looks wrong, and what happens to
Cronbach's alpha if you fix a key.

Nothing leaves your browser. There is no server, no login, no database, no analytics, and no model call. Student
identifier columns (names, emails, IDs, timestamps) are stripped in memory before item analysis runs, and a Playwright
test asserts zero outbound network requests after initial page load under a strict SHA-256 Content Security Policy.

It brings the deterministic checks from [assessment-evals](https://github.com/spaghettigus/assessment-evals) into a
static web app styled with the visual language I built for [RPGLMS](https://rpglms.com), with none of the production
code or backend infrastructure in it.

Dillon Augustus Simmons, Ed.D. My research is on [ORCID](https://orcid.org/0009-0002-3390-6581).

## Where to Start

1. Open the live tool at <https://spaghettigus.github.io/quiz-checkup/>. The default **Before Class** sample opens with
   a six-question algebra quiz containing a wrong answer key (`Q2`), a second equivalent option (`7/8` beside `0.875` in
   `Q1`), three verified items, and a square-root item marked **Skipped** rather than guessed.
2. Click **Reading Passage + Quiz** to inspect exact vs. typography-folded passage highlights, a fabricated quote caught
   verbatim, Haladyna item-writing flaws, and whole-quiz longest-answer bias.
3. Switch to **After Class** to inspect a 30-student Biology export with local PII stripping, click **Test Option C as
   key** on `Q4` to watch Cronbach's alpha climb from `0.74` to `0.88` live, or click **LSAT-1000 (Rizopoulos, 2006)**
   to verify the classical test theory engine against published figures.
4. Read [docs/design.md](docs/design.md) for the Astro Islands boundary, strict CSP setup, pure-CSS design system, and
   psychometric limits.

## What Each Check Catches — and Where It Stops

| Mode         | Check                                          | Catches                                                                                                                                                                                                                                 | Leaves to a person                                                                                                                                               |
| ------------ | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before Class | [`mathVerify`](src/engine/mathVerify/index.ts) | Wrong marked key or a second correct option on exact rationals, integers, linear/quadratic equations, and factored/expanded polynomials                                                                                                 | Square roots, units, trig, word problems, and oversized inputs return `skipped` rather than `rejected`                                                           |
| Before Class | [`grounding`](src/engine/grounding.ts)         | Quoted phrases missing from the source passage; accepts typography differences (curly quotes, em dashes, line breaks) while rejecting a single changed letter                                                                           | Paraphrases and factual claims not written as quotations                                                                                                         |
| Before Class | [`itemFlaws`](src/engine/itemFlaws.ts)         | Duplicate choices, length cues, catch-all options, unemphasized negative stems, unfilled template placeholders, malformed keys, and whole-quiz longest-answer bias (Haladyna et al., 2002)                                              | Content validity, grade-level appropriateness, and subtle distractors                                                                                            |
| After Class  | [`itemAnalysis`](src/engine/itemAnalysis.ts)   | Item difficulty (`p`), corrected item-total discrimination (`r`), Cronbach's alpha (Cronbach, 1951), upper/lower option splits, and suspect keys where another option drew more responses and tracked with stronger rest-of-quiz scores | On a hard 10-item quiz with 30 students, a suspect flag cannot reliably distinguish a wrong key from a shared misconception — treat flags as a prompt to re-read |

## Architecture at a Glance

The site is built on **Astro 7** with static output, strict SHA-256 CSP, and zero client JS in the outer shell:

- **Astro shell (`src/layouts/`, `src/components/astro/`):** header, sticky 4-color signature band, painted 3D SVG
  polyhedra (`d4`, `d6`, `d20` projected in `src/geometry/dice.ts`), methodology guide, footer, and tab switcher.
- **React 19 island (`src/components/react/BeforeClassBench.tsx`, `client:load`):** live draft-quiz parser, inline
  passage quote highlighter, math-claim inspector, option length bars, and one-click Fix Prompt builder.
- **Svelte 5 island (`src/components/svelte/AfterClassAutopsy.svelte`, `client:idle`):** local CSV/TSV parser with PII
  column stripping, custom accessible SVG difficulty-by-discrimination scatter plot with deterministic label collision
  avoidance, what-if answer-key re-scorer, and live LSAT-1000 verification.
- **Pure TypeScript engine (`src/engine/`):** zero Node built-ins, including a pure-TypeScript FIPS 180-4 SHA-256 digest
  so the same engine passes the 202 shared `math_verify` and `grounding` test vectors from `assessment-evals` in the
  browser.
- **Pure CSS design tokens (`src/styles/`):** zero Tailwind, zero CSS-in-JS, zero inline `style=""` attributes, self-hosted
  OFL WOFF2 fonts, and a guardrail script (`scripts/check_css.mjs`) that fails CI on any violation.

## Run and Verify Locally

No API key, backend service, or outbound network call is required after installing packages.

```sh
npm install
npx playwright install chromium
npm run verify
```

With [just](https://github.com/casey/just) installed, `just verify` runs the exact CI pipeline:

1. `npm run format:check` — Prettier across TypeScript, Astro, React, Svelte, and CSS.
2. `npm run check` — `tsc --noEmit` and `astro check`.
3. `npm run check:css` — verifies zero inline styles, zero Tailwind utilities, and zero off-token hex colors.
4. `npm run test` — 233 Vitest tests (202 shared `assessment-evals` vectors, pure-TS SHA-256 cross-check against
   `node:crypto`, Rizopoulos 2006 LSAT-1000 published figures, item-flaw rules, and CSV/parser edge cases).
5. `npm run break-checks` — plants 8 deliberate faults across the engine and fails if any fault slips past the suite.
6. `npm run build` — static Astro build with SHA-256 CSP hashes.
7. `npm run e2e` — Playwright end-to-end checks on desktop (`1280×800`) and mobile (`375×812`) verifying CSP, zero
   console errors, zero outbound requests after load, zero horizontal overflow, and `≥ 48×48px` touch targets.

## References

Cronbach, L. J. (1951). Coefficient alpha and the internal structure of tests. _Psychometrika, 16_(3), 297–334.

Haladyna, T. M., Downing, S. M., & Rodriguez, M. C. (2002). A review of multiple-choice item-writing guidelines for
classroom assessment. _Applied Measurement in Education, 15_(3), 309–333.

Rizopoulos, D. (2006). ltm: An R package for latent variable modeling and item response theory analyses. _Journal of
Statistical Software, 17_(5), 1–25.

Srisomsak, V., Sitticharoon, C., Keadkraichaiwat, I., Meethes, S., & Inpaen, I. (2025). Detection of flawed
multiple-choice questions in preclinical medical education using item difficulty and discrimination indices: A six-year
analysis. _BMC Medical Education, 26_(1), Article 92. https://doi.org/10.1186/s12909-025-08204-5

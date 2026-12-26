# Quiz Checkup

[![ci](https://github.com/spaghettigus/quiz-checkup/actions/workflows/ci.yml/badge.svg)](https://github.com/spaghettigus/quiz-checkup/actions/workflows/ci.yml)

**Try it:** <https://spaghettigus.github.io/quiz-checkup/>

A browser-only quiz checker for teachers. Before class, paste a draft multiple-choice quiz to catch wrong math keys,
fabricated reading quotes, and item-writing giveaways. After students take it, drop a response CSV (one column per
question) to see how each question separated the class, whether an answer key looks wrong, and what happens to
Cronbach's alpha if you swap a key.

**No teacher has used this yet.** Everything runs in your browser with no backend, no account, and no model call.
Student identifier columns are ignored in memory before analysis runs, and the page ships `connect-src 'none'` in its
Content Security Policy so the browser itself refuses outbound requests.

![Demo of Quiz Checkup checking a math quiz and testing a suspect answer key in After Class, moving Cronbach's alpha from 0.74 to 0.88](docs/demo-whatif.gif)

## What I got wrong in the first pass

The math engine is exact, and the first text parser I put in front of it still called right answers wrong. Given
`If x = 4, what is 2x + 3?`, the detector grabbed `2x + 3`, ignored `If x = 4`, and told the teacher `11` was the wrong
answer key. On `Evaluate |3 - 8|.`, it ignored the bars and rejected `5`. Worse, **Copy Fix Prompt** would then tell a
chat model to fix a "verified defect" on a good question.

That broke the one rule that makes a checker usable: skip what you cannot read, and never cry wolf on a good key. I
changed `detectMathClaim` ([`src/engine/quizParser.ts`](src/engine/quizParser.ts)) to only auto-check stems where the
whole question is accounted for, and kept those prompts in the test suite so they stay skipped.

Dillon Augustus Simmons, Ed.D. My research is on [ORCID](https://orcid.org/0009-0002-3390-6581).

## Part of a set from building [RPGLMS](https://rpglms.com)

`assessment-evals` holds the specifications, multi-language test vectors, and error-rate studies; this repo puts those
checks into a browser tool styled with RPGLMS's visual tokens, with none of the production backend or application code.
`item_analysis` is Python-only in `assessment-evals`; the TypeScript implementation here is new.

- **quiz-checkup** — try the checks in your browser
- [assessment-evals](https://github.com/spaghettigus/assessment-evals) — how the checks work, and how often they're wrong
- [llm-job-runtime](https://github.com/spaghettigus/llm-job-runtime) — running long AI jobs without losing work or money
- [rpglms-mcp](https://github.com/spaghettigus/rpglms-mcp) — letting AI assistants draft courses, with a validation loop

## Try the built-in samples

1. **Before Class — AI Algebra Quiz (default):** Six questions with one duplicate correct option (`7/8` beside `0.875`
   in `Q1`), one wrong key (`Q2`), three verified items, and one square-root item marked **Skipped** instead of guessed.
2. **Before Class — Reading Passage + Quiz:** Exact vs. typography-folded passage highlights, a fabricated quote caught
   verbatim, Haladyna item-writing cues, and whole-quiz longest-answer bias.
3. **After Class — 30-Student Biology CSV:** Ignores `Timestamp`, `Student Name`, and `Email Address` locally, flags
   `Q4` as a suspect key (`r = -0.70`), and lets you click **Test Option C as key** to watch Cronbach's alpha jump from
   `0.74` to `0.88` live.
4. **After Class — LSAT-1000 (Rizopoulos, 2006):** Loads 1,000 response rows and prints published difficulties and
   uncorrected correlations beside the live computed figures (`α = 0.295`), along with the corrected correlations.

## What each check catches — and where it stops

| Mode         | Module                                         | Catches                                                                                                                                                                                                                                                | Leaves to a person                                                                                                                                                                                                                                                                                                                                            |
| ------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before Class | [`mathVerify`](src/engine/mathVerify/index.ts) | Wrong key or a second correct option on exact rationals, integers, linear/quadratic equations, and factored or expanded polynomials                                                                                                                    | Equations are checked by substitution rather than solved, so an incomplete root like `x = 4` on `x^2 - 16 = 0` passes unless `x = ±4` is also an option. Radicals, substitution wordings (`If x = 4...`), absolute values, units, and word problems are skipped.                                                                                              |
| Before Class | [`grounding`](src/engine/grounding.ts)         | Quoted phrases missing from the source passage; tolerates curly quotes, em dashes, and line breaks while rejecting a single changed letter                                                                                                             | Paraphrases and factual claims not written in quotation marks.                                                                                                                                                                                                                                                                                                |
| Before Class | [`itemFlaws`](src/engine/itemFlaws.ts)         | Duplicate choices, length cues, catch-all options, unemphasized negative stems, unfilled `{{placeholders}}`, malformed keys, and whole-quiz longest-answer bias (Haladyna et al., 2002)                                                                | Content accuracy, grade level, and subtle distractors.                                                                                                                                                                                                                                                                                                        |
| After Class  | [`itemAnalysis`](src/engine/itemAnalysis.ts)   | Difficulty (`p`), corrected item-total discrimination (`r`), Cronbach's alpha (Cronbach, 1951), row-order-invariant upper/lower option splits, and suspect keys where another option drew more responses and tracked with stronger rest-of-quiz scores | Without a `KEY` row, keys default to the most common answer and suspect-key checks pause until you confirm the key. On a hard 10-item quiz with 30 students, student answers alone cannot separate a wrong key from a shared misconception (see the [false-alarm table](https://github.com/spaghettigus/assessment-evals#three-ways-to-check-an-answer-key)). |

## Run and verify locally

No API key or network service is used after installing packages.

```sh
npm install
npx playwright install chromium
npm run verify
```

With [just](https://github.com/casey/just) installed, `just verify` runs the same checks as CI:

1. `npm run format:check` — Prettier across TypeScript, Astro, React, Svelte, and CSS.
2. `npm run check` — `tsc --noEmit`, `astro check`, and `svelte-check`.
3. `npm run check:css` — checks for zero inline styles (required by the CSP) and zero off-token hex colors.
4. `npm run test` — 236 Vitest tests, including **192 shared test vectors** vendored from
   [`assessment-evals@e760e4f`](https://github.com/spaghettigus/assessment-evals/commit/e760e4fd69c60fb198d0c85756de702e50e78f77)
   (`146` `math_verify` + `46` `grounding`), Rizopoulos (2006) LSAT-1000 checks, and parser/CSV edge-case tests.
5. `npm run break-checks` — verifies the unmodified suite passes first, then plants 9 deliberate faults across the
   engine and fails if any survives.
6. `npm run build` & `SITE_BASE=/quiz-checkup/ npm run build` — static builds with SHA-256 CSP hashes and `connect-src 'none'`.
7. `npm run e2e` — Playwright tests on desktop (`1280×800`) and mobile (`375×812`) checking CSP (`connect-src 'none'`
   actively blocking `fetch`), zero console errors, zero outbound requests after load, zero horizontal overflow, and
   `≥ 48×48px` hit targets on buttons, tabs, selects, and the file input label.

Architecture tradeoffs, measured page weight (`117.1 KB` gzipped JS across both islands, `5.7 KB` gzipped CSS, `14.7 KB`
gzipped HTML, plus `521.3 KB` across 10 self-hosted OFL WOFF2 font files), and CSV/CSP details are in
[docs/design.md](docs/design.md). Font licenses are in [src/assets/fonts/OFL.txt](src/assets/fonts/OFL.txt).

## References

Cronbach, L. J. (1951). Coefficient alpha and the internal structure of tests. _Psychometrika, 16_(3), 297–334.

Haladyna, T. M., Downing, S. M., & Rodriguez, M. C. (2002). A review of multiple-choice item-writing guidelines for
classroom assessment. _Applied Measurement in Education, 15_(3), 309–333.

Rizopoulos, D. (2006). ltm: An R package for latent variable modeling and item response theory analyses. _Journal of
Statistical Software, 17_(5), 1–25.

Srisomsak, V., Sitticharoon, C., Keadkraichaiwat, I., Meethes, S., & Inpaen, I. (2025). Detection of flawed
multiple-choice questions in preclinical medical education using item difficulty and discrimination indices: A six-year
analysis. _BMC Medical Education, 26_(1), Article 92. https://doi.org/10.1186/s12909-025-08204-5

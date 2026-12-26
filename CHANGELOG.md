# Changelog

## 0.1.0 (2026-12-25)

- Initial static web application built with Astro 7, React 19, Svelte 5, and pure CSS tokens with strict SHA-256 CSP.
- **Before Class workbench:** plain-text multiple-choice parser, exact rational/polynomial `mathVerify`, passage
  `grounding` with inline exact/folded highlights, Haladyna item-flaw checks, whole-quiz longest-answer bias detection,
  live math-claim inspector, and Copy Fix Prompt generator.
- **After Class workbench:** local CSV/TSV parser with automatic in-memory PII column stripping, corrected item-total
  item analysis, Cronbach's alpha, interactive SVG difficulty-by-discrimination scatter plot with deterministic label
  placement, one-click what-if answer-key re-scoring, and live Rizopoulos (2006) LSAT-1000 verification.
- Verification suite: 233 Vitest tests (including 202 shared `assessment-evals` vectors), 8-fault mutation script
  (`break-checks`), CSS/CSP guardrail check, and desktop/mobile Playwright end-to-end checks.

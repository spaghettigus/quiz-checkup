# Changelog

## 0.1.0 (2026-12-26)

- Initial static web app built with Astro 7, React 19, Svelte 5, pure CSS tokens, and strict SHA-256 CSP (`default-src 'self'`, `connect-src 'none'`).
- **Before Class:** plain-text multiple-choice parser with conservative whole-stem math detection, exact rational and polynomial `mathVerify`, passage `grounding` with exact/folded highlights, Haladyna item-writing checks, whole-quiz longest-answer bias detection, live math-claim editor, and Copy Fix Prompt builder.
- **After Class:** browser-local CSV/TSV parser with student-identifier and Google Forms / Canvas metadata stripping plus per-column toggle confirmation, corrected item-total analysis, Cronbach's alpha, row-order-invariant option splits, interactive SVG scatter plot with label collision avoidance, what-if answer-key preview, and live Rizopoulos (2006) LSAT-1000 comparison table.
- Verification suite: `tsc`, `astro check`, `svelte-check`, CSS/CSP guardrails, 236 Vitest tests (including 192 shared vectors from `assessment-evals@e760e4f`), 9-fault baseline-checked mutation script, and desktop/mobile Playwright end-to-end checks.

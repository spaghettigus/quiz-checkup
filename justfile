# Local development and verification recipes. `just verify` matches CI.

default: verify

# Format check, typecheck, CSS/CSP guardrails, unit & vector tests, mutation checks, build, and Playwright E2E.
verify:
    npm run format:check
    npm run check
    npm run check:css
    npm run test
    npm run break-checks
    npm run build
    npm run e2e
    SITE_URL=https://spaghettigus.github.io SITE_BASE=/quiz-checkup/ npm run build

# Local dev server.
dev:
    npm run dev

# Build for root hosting or a sub-path (e.g. `just build /quiz-checkup/`).
build base="/":
    SITE_BASE="{{base}}" npm run build

# Engine unit, vector, and mutation checks without browser tests.
unit:
    npm run check
    npm run check:css
    npm run test
    npm run break-checks

# Playwright E2E tests (expects Playwright Chromium installed).
e2e:
    npm run build
    npm run e2e

# Format all supported source files with Prettier.
format:
    npm run format

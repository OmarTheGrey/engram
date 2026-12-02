---
date: 2026-12-02
author: claude-agent
type: milestone
card: README
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - make lint
  - make lint-docs
  - uv run pytest research/tests
  - pnpm exec vitest run --project @engram/cli
  - pnpm exec vitest run --config test/e2e/vitest.config.ts test/e2e/tui.e2e.test.ts
supersedes: none
---

**What.** This card's gates were run on branch a3-readme.

**Why.** The card touches the cli package (validate.ts, the screenshot script) and the TUI, and every README sentence goes through the claims check.

**Result.** `make lint` passed (biome, tsc, ruff, mypy: 122 files). `make lint-docs` passed (prose, log, absorbed, claims). `uv run pytest research/tests` gave 1309 passed and 1 skipped. The cli project gave 71 files and 1291 passed with 1 skipped. The TUI e2e test under a pseudoconsole passed 7 of 7. The PR gate passed on PR.md. `make tui-video` twice in a row wrote the same sha256.

**Consequence.** Ready for review. The full `make test` is left to the orchestrator's serial run.

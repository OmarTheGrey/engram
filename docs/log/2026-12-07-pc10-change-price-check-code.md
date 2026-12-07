---
date: 2026-12-07
author: claude-orchestrator
type: change
card: PC10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/price-check.ts
  - packages/runner/scripts/run.ts
  - packages/runner/test/price-check.test.ts
  - packages/runner/test/spend-cap.test.ts
supersedes: none
---

**What.** A new module, `packages/runner/src/price-check.ts`, and one call in each live path of `packages/runner/scripts/run.ts` (GateMem and MEM-INV-Bench, LongMemEval, lint, fault set), right after `liveConfig` and before data, cassettes or the journal.

**Why.** The decision `docs/log/2026-12-07-pc10-decision-price-check.md`.

**Result.** Before: a live run started on whatever OpenRouter billed. After: it starts only when each pinned endpoint's listed prices equal the recorded ones; otherwise `PriceCheckRefused` (a `LiveRunRefused`) names model, tag, recorded and live prices, exit 2, nothing created. 29 tests in `price-check.test.ts`, none reaching the network; the spend-cap subprocess tests read a saved listing through `ENGRAM_PRICE_LISTINGS`. Registered bytes: no fixture, cassette or results file moves; code a pilot config runs is edited, so card PC5 runs at this card's merge commit or later.

**Consequence.** AGENTS.md's live-run line documents it.

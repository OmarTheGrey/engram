---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/price-check.ts
  - packages/runner/test/price-check.test.ts
supersedes: none
---

**What.** `ENGRAM_PRICE_LISTINGS`, which makes the price check read saved listings in place of the network, is honoured only under the test runner (`VITEST` set and non-empty); set anywhere else, a live run refuses, exit 2, saying the seam is for tests only.

**Why.** The review found that the seam worked in a real live run, so stale files could pass the check.

**Result.** `listingsFolder` in `packages/runner/src/price-check.ts` decides it, and `priceCheck` calls it first, so the refusal holds even for a run with no pin. Tests: the variable without `VITEST`, with it empty and with it set, and a `run.ts` subprocess with `VITEST` empty refusing before its output folder exists.

**Consequence.** An operator cannot check against a hand-saved listing; the network listing is the only one a live run reads.

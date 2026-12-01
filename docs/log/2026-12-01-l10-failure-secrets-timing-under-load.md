---
date: 2026-12-01
author: claude-agent
type: failure
card: L10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/policy/secrets.test.ts
  - "pnpm exec vitest run --project @engram/core"
  - "pnpm exec vitest run --project @engram/core test/unit/policy/secrets.test.ts"
supersedes: none
---

**What.** In the whole `@engram/core` project run, one test failed: "hand rule 1, secret/aws-secret-key, is admitted", in the secrets guard's backtracking admission.

**Why.** The admission test times a rule's growth and cost as ratios; with other agents' processes on the machine, one timing fell outside its bound. This card changes no file under `packages/core/src/policy`.

**Result.** The whole project gave 3,979 passed, 1 failed, 1 skipped; the file alone then gave 254 passed. Load, not a regression.

**Consequence.** None for this card; the orchestrator's serial run should pass it.

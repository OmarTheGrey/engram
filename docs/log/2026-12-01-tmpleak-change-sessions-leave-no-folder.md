---
date: 2026-12-01
author: claude-agent
type: change
card: TMPLEAK
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/conditions.ts
  - packages/runner/src/replay-validate.ts
  - packages/pi-extension/test/harness.ts
  - packages/runner/test/temp-leak.test.ts
  - packages/pi-extension/test/temp-leak.test.ts
  - ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/runner packages/runner/test/temp-leak.test.ts
supersedes: none
---

**What.** Every pi session the runner and the pi-extension harness build now keeps pi's credentials and model catalogue in memory (`sessionModelRuntime` in conditions.ts), so pi writes nothing into the session's temporary cwd; the harness removes each `engram-s05-*` folder it made when its test file ends.

**Why.** Card X23's finding: pi rewrote `.pi-agent/auth.json` and `models-store.json` after the run removed the cwd, so the folder came back and stayed.

**Result.** Before the fix the new tests failed 5 of 5 (3 `engram-rn1-*`, 2 `engram-b4-*`, 30 `engram-d3-*`, 8 `engram-b5-*` left) and the harness test 1 of 1; after it, all pass. The runner project passes 667 tests (49 files), pi-extension 262 (18 files), every cassette still hit. Mutations: the file-backed runtime restored in conditions.ts, replay-validate.ts or the harness, or the harness's folder registry dropped, each fail the tests.

**Consequence.** No new leftover folders; `make clean-temp` removes the old ones.

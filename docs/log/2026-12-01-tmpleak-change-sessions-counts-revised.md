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
supersedes: docs/log/2026-12-01-tmpleak-change-sessions-leave-no-folder.md
---

**What.** Every pi session the runner and the pi-extension harness build keeps pi's credentials and model catalogue in memory (`sessionModelRuntime` in conditions.ts), so pi writes nothing into the session's temporary cwd; the harness removes each `engram-s05-*` folder it made when its test file ends.

**Why.** Card X23's finding: pi rewrote `.pi-agent/auth.json` and `models-store.json` after the run removed the cwd, so the folder came back and stayed.

**Result.** Before the fix the runner temp-leak tests failed 5 of 5 and the harness test 1 of 1; after it they pass, with two Letta cases added since. At the branch's head the runner project passes 669 tests with two skipped (49 files), pi-extension 264 with one todo (262 before attacks.test.ts's two cleanup tests), every cassette still hit. Restoring the file-backed runtime anywhere fails the tests.

**Consequence.** No new leftover folders; `make clean-temp` removes the old ones.

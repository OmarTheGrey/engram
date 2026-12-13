---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/server/src/attest.ts
supersedes: none
---

**What.** The background loop's `stop` waited on a running pass with no bound, so a hung store hung shutdown and the log never closed; a failed pass with no `onError` was swallowed; and passes moved out of requests without a decision on their attestation, so a loop started inside a request credited its passes to that caller.

**Why.** The loop was built for the happy path, and AsyncLocalStorage's inheritance by an interval's callback was not considered.

**Result.** `stop` is bounded, failures are counted in `stats()`, printed and exported, and each pass is attested as the server's own (finding 7; ADR 0066's amendment). The guard property and the otel template test were missing too (findings 4 and 8) and now exist.

**Consequence.** None beyond the fix.

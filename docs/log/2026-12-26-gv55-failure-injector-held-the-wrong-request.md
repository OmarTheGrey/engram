---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV55
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/transport-faults.ts
  - packages/core/test/db/transport.test.ts
supersedes: none
---

**What.** The first fault injector was itself at fault twice. Its patched postMessage dropped the transfer list, so no worker started and every test failed for that reason. Then it could delay the request after the armed one, which waited for a flag while the worker waited for a sleeper; each such trial lost ten seconds and ended in the injector's own error.

**Why.** The fault in force was shared state; which request it was meant for was not.

**Result.** The main thread now marks the armed request as its own. The tests were run again on the code before the fix (15 of 15 fail) and after it, and the first readings of what a guard answered were thrown away and taken again.

**Consequence.** A red test is read for its reason before the fix is written.

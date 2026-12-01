---
date: 2026-12-01
author: claude-agent
type: failure
card: E2.16
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/policy/secrets.test.ts
  - packages/core/scripts/admission.ts
supersedes: none
---

**What.** "admission refuses a quadratic rule and a slow linear one" in `secrets.test.ts` timed out at 30 s, in the whole file and alone, while other agents loaded the machine.

**Why.** It times regular expressions on adversarial input (`scripts/admission.ts`), which this card does not touch; its cost scales with the machine's load.

**Result.** Every other test in the file passes; in the later run of the whole @engram/core project (3,939 passed) it passed too, so the timeout was load, not this change.

**Consequence.** The orchestrator's serial `make test` decides it; if it fails there too, the test needs its own timeout.

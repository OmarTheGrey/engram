---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/strict.ts
  - packages/gateway/test/strict.test.ts
supersedes: docs/log/2026-12-26-gv36-failure-strict-showed-uncited.md
---

**What.** `strict` could show a statement the model did not make: of a sentence denying that Dr. Smith left, the refusal and then "Smith left" with its citation. It also printed 10 to the sixth as 106.

**Why.** It took the full stop of a short form for a sentence's end, refused what stood before it and showed the rest; and it showed core's folded text, not the model's.

**Result.** The recheck also found uncited sentences passing after a stop followed by a footnote, a picture or a dash, results that changed with how the reply was cut (222 of 20,000), and work that grew faster than the reply.

**Consequence.** A splitter that decides one kind of boundary cannot avoid both faults, so it is replaced, not patched.

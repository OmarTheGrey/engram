---
date: 2026-12-03
author: claude-agent
type: decision
card: E1.6c
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/verify.ts
  - packages/core/test/unit/log/attacks.test.ts
supersedes: none
---

**What.** The verifier's notes: when a signed stored checkpoint covers the head and no held one does, a note of its own (stored covers the head, none kept outside given, or N entries after the latest kept outside) replaces the general limit; the limit keeps E1.6-7's sentence and adds the stored-checkpoint case; every UNSIGNED note that names a next step says to give the latest checkpoint kept outside to `log checkpoint --checkpoint` before signing, never to sign at the head alone.

**Why.** One note per reason, naming the reason; the general limit would repeat it. The first remedy ("keep one at the head and give it") signed a cut log (review E1.6c-2), and the earlier "sign a new checkpoint to cover them" had the same flaw.

**Result.** Tests match each note's reason and remedy.

**Consequence.** If wrong, only wording moves; the verdict does not.

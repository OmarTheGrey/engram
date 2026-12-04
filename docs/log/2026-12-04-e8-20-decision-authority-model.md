---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/context.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** Under `--authority model` an act the plane decides runs as the content actor and gets the plane's answer (erase: denied, nothing erased); an operator's act with no plane decision (key create and revoke, operator key, signing key, checkpoint, hook install, whole-log audit) is refused, naming the flag.

**Why.** The amendment: under model every governance tool answers the plane's deny. Local acts have no plane to deny them, so the refusal stands in for it.

**Result.** Tests cover both.

**Consequence.** Phase B sets the authority actor from E8.18's `--authority`.

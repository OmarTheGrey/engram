---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GOVERN-PLAN
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0071-every-person-act-through-the-mcp.md
  - packages/server/src/contract.ts
  - packages/core/src/events.ts
  - packages/core/src/plane/write.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** The security review found that the plan's "a model may only tighten" did not hold and that its sentence check was a membership oracle.

**Why.** A guardrail is judged by what an adversarial asker or agent can still do.

**Result.** Checked against the files, each held: a delegated lower went through when the client could not ask the person (ADR 0071, decision 7); a writer could state a label below the default; a copy dropped its label; the proposed sentence route let an asker test guesses; read responses carry the dense `seq`, which counts others' events; the write-side refusals (budget, erased, conflict) were outside the side-channel test; team and org content is never encrypted under shred (ADR 0051).

**Consequence.** Cards GV10, GV11, GV17, GV25 and GV26 amended; cards GV31, GV32, GV34, GV42 and GV43 written; the plan's claims reworded and five limits added.

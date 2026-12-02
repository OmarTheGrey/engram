---
date: 2026-12-02
author: claude-agent
type: failure
card: RDV
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - README.md
  - scripts/check-claims.ts
supersedes: none
---

**What.** The first README carried false or overstated feature sentences, even though `check-claims.ts` passed.

**Why.** The phrasing check refuses listed phrasings only. Sentences copied from AGENTS.md, the old README or the ledger inherited their errors, and the agent's verification report did not catch them either (for example the backends of the invariants and the replay outcomes).

**Result.** The review found 3 blockers and 6 majors, each a wording error with a file and line, all fixed in `change-review-fixes`.

**Consequence.** A README claim is checked against the code it names, not against another document's sentence.

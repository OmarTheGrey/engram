---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV10
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - scripts/check-prose.ts
  - packages/core/src/items.ts
  - packages/core/test/property/clearance.test.ts
supersedes: none
---

**What.** The final review's non-blocking points. (1) MANIFEST's h1-leakage row names 2e3aa68fe, though its bytes were regenerated at 703ebc13d (new probes, script unchanged). (2) check-prose.ts's MOJIBAKE pattern covers all Markdown and HTML under docs/, so real non-English text pairing a capital A circumflex or A tilde with a Latin-1 symbol would trip it; none does today. (3) items.ts's reachOf oracle wrapper filters items by clearance but passes contents(ids) and hashOf(id) through (test-only).

**Why.** Recorded for a later card, with round 3's evidence: a 19-case core probe gave eve one answer and event trail for items above her clearance and a never-held id (explainAbsent, whoCanReadItem, checkConfirm, changeGrants, promote, readById, guard); pat's explainAbsent answered only under payroll. leakage.py reproduced e9e3d449... exactly. make test-invariants ran with ENGRAM_PG=skip (76 passed, 39 skipped); the merge step's run passed all 115.

**Result.** None blocks.

**Consequence.** (1) the squash rewrite; (2) a known limit; (3) filter both.

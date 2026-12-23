---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - AGENTS.md
  - CLAUDE.md
supersedes: none
---

**What.** The second review: the `engram audit verify` line of AGENTS.md (and CLAUDE.md) still said rule 3 names each item a facet withhold kept from the viewer by a sha256 commitment, the design the fix pass removed as a leak. The fix pass reworded the `--projection` line and missed this one; `make lint-docs` passed, since the two files still matched each other.

**Why.** The fix pass searched the manual for the projection words, not for the removed field's description.

**Result.** The line now says rule 3 reads the facet commitments an offboarding after the head chained in the item's erase event, fails at counts when none opens, names nothing of what is kept from the viewer, and that export and verify read the operator key.

**Consequence.** None beyond the line.

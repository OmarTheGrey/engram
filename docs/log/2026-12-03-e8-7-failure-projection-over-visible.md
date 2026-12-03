---
date: 2026-12-03
author: claude-agent
type: failure
card: E8.7
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/findings.test.ts
  - packages/core/src/plane/findings.ts
supersedes: none
---

**What.** The first `openFindings` ran the projection over the viewer's visible events only; the edit-scope test showed that a member of the old scope kept the moved item's finding open.

**Why.** A moving write's event names only its target scope (a finding entry).

**Result.** Openness is now judged over the whole log and only the lint event's visibility filters; the test asserts the old member's list loses the finding.

**Consequence.** A decision entry and ADR 0055, decision 3.

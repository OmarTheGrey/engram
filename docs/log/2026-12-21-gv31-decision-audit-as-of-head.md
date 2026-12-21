---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/audit/report.ts
  - packages/core/src/plane/withheld.ts
  - packages/core/src/policy/withhold.ts
supersedes: none
---

**What.** Following the coordinator's decisions:
- A viewer's recount uses the withholds as they stood at the report's head. They are rebuilt from the log's own set, pause, release, resume and offboarding events (`withholdRowsAt`), with the items folded from the events. The side table and its erasure are untouched.
- A viewer's statement names `counting: 2`. A report naming none is recounted by the first rule, so older reports verify. A whole-log report names none, since both rules count it alike, and its bytes are unchanged.
- The scope diff is not changed: it judges withholds at its own time on both sides and signs nothing.

**Why.** The log is the record, and its chain covers it.

**Result.** After an offboarding, an item withhold or a pause still verifies. A facet withhold fails at counts, with that reason named.

**Consequence.** A new counting rule needs a new version number.

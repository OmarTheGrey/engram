---
date: 2026-12-28
author: claude-orchestrator
type: decision
card: GV69
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0010-retention-retires.md
  - packages/core/src/plane/offboard.ts
supersedes: none
---

**What.** A sweep the store fails does not keep the person scope frozen: the report closes the erasure and says how many scopes were not swept. A failure of the log or of the operator key still leaves it open.

**Why.** A failed delete already closes with a report that says to run again. A store that never lists one scope would otherwise freeze a person for good. A report over a key that was not shredded would claim more than was done.

**Result.** The unswept scopes are one deny event in the person scope, a count in the reason and in the receipt, unchecked at verification, and exit 1.

**Consequence.** Another run sweeps. What can be adopted before it is in the entry on the gap under redaction.

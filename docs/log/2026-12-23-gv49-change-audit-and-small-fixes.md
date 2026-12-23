---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/audit/report.ts
  - packages/core/src/policy/withhold.ts
  - packages/core/test/unit/audit/report.test.ts
  - packages/cli/scripts/tui-screens.ts
  - packages/cli/test/tui/screens.test.ts
  - docs/design/screens/doctor.ansi
  - docs/tasks/GV49.md
supersedes: none
---

**What.** GV31's final check closed: the audit report's counting rule 3 (withholds at the clamped time, facet-held items by commitment) and rebuilt withhold rows without `agent`. Also: the doctor screenshot byte-stable (a key id stand-in, the workspace's model folder), regenerated; the 4417 checks exact in four suites; nine stale status lines corrected; card GV49 written.

**Why.** The orchestrating session's notes for the round.

**Result.** Pilot-run code edited: none beyond the other change entries. Registered bytes: unmoved. The whole-log report's bytes are unchanged; viewer reports from rules 1 and 2 verify as before.

**Consequence.** `engram audit export --as` now writes rule 3.

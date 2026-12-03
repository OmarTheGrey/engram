---
date: 2026-12-03
author: claude-agent
type: change
card: E9.6
chapter: implementation
pillar: distill
hypothesis: none
evidence:
  - packages/ui/test/procedures.test.ts
  - packages/server/test/leakage.test.ts
  - packages/view/src/procedures.ts
supersedes: none
---

**What.** The verification's last points: a UI test that the client pins the version shown (an older version is refused under `engram/approval/stale`); the leak suite's procedural canary probed by an agent member of team:x, asserted and not recorded, so the row does not move; `scanText`'s unreachable branch removed; the UI README's status lines, the roadmap row, the fix-pass entry's mutant claims and PR.md's plan corrected.

**Why.** Verification of 2026-12-03 (`scratchpad/verify-e9-6.md`), items 1 to 5.

**Result.** Mutant K3 (the client drops `reviewed_version`) fails the new UI test; M3 (the source check dropped from `procedureDisclosed`) fails the leak suite. UI 7, leak suite 14 and view 8 tests pass.

**Consequence.** None.

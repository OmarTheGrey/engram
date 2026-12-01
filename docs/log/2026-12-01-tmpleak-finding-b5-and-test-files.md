---
date: 2026-12-01
author: claude-agent
type: finding
card: TMPLEAK
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/longmemeval-probe.ts
  - packages/pi-extension/test/attacks.test.ts
  - scripts/clean-temp.ts
supersedes: none
---

**What.** Two kinds of leftover the earlier finding did not name. LongMemEval's probe (`engram-b5-*`, longmemeval-probe.ts) leaked the same way, through `conditionSession`: 2,586 such folders on the lead's machine. And 285 `engram-s05-*` folders hold `control.txt`, and seven hold a `ranN.txt`, files attacks.test.ts writes into the harness's cwd.

**Why.** Counted read-only with `find` in the temporary folder on 2026-12-01 while writing `make clean-temp`.

**Result.** The fix covers `engram-b5-*` (the B5 case of the temp-leak test leaves nothing). `make clean-temp` leaves `engram-b5-*` alone and refuses the folders holding test files, listing each.

**Consequence.** For the orchestrator: whether to add `engram-b5-` to the prefixes and accept those test files in `engram-s05-*`, or to delete them by hand.

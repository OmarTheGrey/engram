---
date: 2026-12-02
author: claude-agent
type: decision
card: ERASE-RES
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - docs/decisions/0010-retention-retires.md
  - docs/tasks/backlog.md
supersedes: docs/log/2026-12-02-erase-res-decision-put-back.md
---

**What.** The window between the purge's last check and its delete is narrowed by a write-back, not closed by a conditional delete: after the delete, if the log holds a change to the item since the check and the projection holds it active at that ref, the projected version is written back.

**Why.** The adapter contract has no compare-and-delete; adding one changes every adapter and the conformance suite. Settle's put-back is the plane's existing answer to the same race.

**Result.** What remains, two store calls long (the verification's probes P1 and P2): an edit made between the re-read and the delete is deleted with no event naming it; an edit another handle lists before the delete and adopts after the write-back's check is adopted, gone from the store, and retracted by the next adoption.

**Consequence.** A backlog row for a conditional delete in the contract.

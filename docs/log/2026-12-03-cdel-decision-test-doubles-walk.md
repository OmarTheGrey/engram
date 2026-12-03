---
date: 2026-12-03
author: claude-agent
type: decision
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/doubles-delete-if.test.ts
  - packages/core/test/property/invariants.test.ts
  - docs/tasks/backlog.md
supersedes: docs/log/2026-12-03-cdel-decision-test-doubles-all.md
---

**What.** The invariants' two-handle walk's double gains `deleteIf`, as every double overriding `delete` does (14 files, a source-scan guard); its effect is restated (V-1).

**Why.** The fix pass said the walk had let the purge bypass its points and crashes; the walk's purges come from its final adoption on the raw store, before the card as after.

**Result.** The walk's double gains a `deleteIf` with the points the purge's read and delete would pass; draws and interleavings are byte-identical to main (the verification's 300-run hashes). At the committed seed it is never called; a purge in the walk cannot crash, since adopt ops run with no crash plan.

**Consequence.** A backlog row asks for a walk step that pauses and crashes a purge; the lead owns the file.

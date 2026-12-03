---
date: 2026-12-03
author: claude-agent
type: finding
card: CDEL
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0059-conditional-delete.md
  - docs/tasks/backlog.md
supersedes: none
---

**What.** What the conditional delete leaves open.

**Why.** The card closes the purge's window where a store allows it and must name the rest.

**Result.** Mem0 compares then deletes, so another Mem0 client's update between the two calls is lost. On files and Letta, a writer that opened the file before the rename and writes in place after the judge loses its write. mcp-memory loses a hand edit that takes no lock, as every write does. Offboarding's deletes and the sweep stay unconditional by design. A receipt verifier does not check the stated `conditional_delete` against the store it is given.

**Consequence.** Backlog rows for the Mem0 window and the verifier check; the in-place writer is named in ADR 0059.

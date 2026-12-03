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
supersedes: docs/log/2026-12-03-cdel-finding-remaining-windows.md
---

**What.** What the conditional delete leaves open after the review fix pass.

**Why.** The card names what it cannot close.

**Result.** Mem0 compares then deletes in two calls. On files and Letta, a writer that opened the file before the rename and writes in place after the judge; a put-back whose tombstone cannot be removed leaves two names until the next locked call; a Letta stop between marking gone and committing leaves HEAD's version. mcp-memory loses a hand edit that takes no lock, as every write does. An edit to what the plane does not read is deleted with the record. The receipt verifier does not check the stated `conditional_delete`.

**Consequence.** Backlog rows for Mem0 and the verifier; the rest is in ADR 0059.

---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV51
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/test/unit/receipt.test.ts
  - packages/core/src/log/redact.ts
supersedes: none
---

**What.** An erasure receipt counts an item redacted by the offboarding that has no chain entry (written before the log kept its chain) as labelled when the log keeps it at a schema version above `UNLABELLED_VERSION`, and so states the label's limit.

**Why.** Card GV9's final review, point 1: the label left with the content, and no commitment records whether the item held one. Stating a label that was not there is a limit too wide; omitting one that was claims more than the receipt can. The reviewer proposed it. Only a direct core caller reaches it: every surface's log is chained from its first event.

**Result.** Two tests (redaction, shred) failed first and pass; the receipt still verifies, since the verifier reads the same body.

**Consequence.** A version 2 item without a label written before the chain is stated as labelled; a receipt issued before this card on a log whose chain began after card GV9, labelled items written before it, now fails at the record for lacking the line.

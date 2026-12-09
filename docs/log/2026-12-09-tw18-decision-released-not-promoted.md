---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW18
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0053-approval-queue-as-a-projection.md
  - packages/core/src/plane/hold.ts
  - packages/core/src/plane/approvals.ts
supersedes: none
---

**What.** The card's Decision, as an amendment to ADR 0053 on top of card TW16's: a held answer is a candidate `model` record whose request closes as `released` by the owner's own act, never a promotion nor ADR 0049's acceptance; the release is the record's next version, retired, holding the text as delivered; the asker's delivery is a projection over release events (`twinDeliveries`), never a grant; an edit closes as `edited` and opens the next request.

**Why.** A promotion would make model content active in the person's scope; acceptance applies to semantic candidates only. A retired version keeps the delivered words in the log, erased with the person, and out of every read.

**Result.** Requests on held answers carry `hold`; a log with none gives the queue byte for byte (`answer-hold.golden.json`).

**Consequence.** A twin that acts (plan section 8) takes this hold as its floor.

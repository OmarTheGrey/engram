---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW17
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/twin-answer.ts
  - docs/decisions/0063-the-employee-twin.md
  - docs/tasks/TW17.md
supersedes: none
---

**What.** The responder runs in the person's own context and composes from the items a verified asker's own ask returned, read from the log by its read id; it never reads as the asker.

**Why.** The card's Decision: a person's session that read as the asker would append a read under the asker's id, which ADR 0063 decision 6 forbids. The card's first form holds, so no ADR: it changes no one's right to append a read.

**Result.** `twinAskEvidence` answers only from the person's own context, for an ask of that person's twin by another actor (`readAskedOf`); another's ask, a plain read, the person's own ask and an unknown id answer alike, and nothing is appended. ADR 0063 gains an amendment, decision 7 as built.

**Consequence.** Delivery to the asker is a channel's (cards TW18, TW52, TW53); the question reaches the responder from the asker, never from the log.

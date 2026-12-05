---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TWIN-PLAN
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - docs/tasks/TW45.md
  - docs/tasks/TW52.md
  - docs/tasks/TW53.md
  - docs/tasks/TW54.md
  - docs/tasks/TW55.md
  - docs/tasks/TW57.md
supersedes: none
---

**What.** The review of wave 6 found five cards that, as first written, would hand someone more than the grants admit.

**Why.** Each card checked the read path and missed a channel beside it: a Slack reply into a channel, and a door's unrestricted key (TW53); OpenClaw's general read and write on a colleague's turn (TW54); Hermes reading as its owner on every channel (TW55); a twin's free outgoing text and its escalation to another owner (TW52); an adapter loaded with no asker (TW57).

**Result.** Fixed in the cards: replies to the asker alone; an ask-only key enforced where the server binds the actor (TW45); conversation turns through the ask surface only; reads on the owner's own turns only; outgoing turns of the asker's question and answering-side ids only; a serve token from core, and deletion when stale.

**Consequence.** Any component holding another person's credential holds an ask-only key.

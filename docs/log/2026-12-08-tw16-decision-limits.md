---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW16
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/ask.ts
  - docs/decisions/0053-approval-queue-as-a-projection.md
supersedes: none
---

**What.** One open question per asker and person (`ASK_OPEN_LIMIT`), 2,000 characters (`ASK_QUESTION_MAX`, TW13's bound), a note of at most 8,000 characters, and an answer's grant ending 30 days after it is given unless the owner names an end, within ADR 0034's one-year cap.

**Why.** The card read "a second open ask over the limit is refused", so one; it keeps the queue to one line per colleague. A refusal by limit depends only on the asker's own questions, so it tells nothing of the person. A bound refuses before the log, as TW13's does; a limit refusal is an event, since it is spam control.

**Result.** `engram/ask/limit` is one deny event; an over-long question is `InvalidCallError` (400).

**Consequence.** A later card may raise the limit by a policy option.

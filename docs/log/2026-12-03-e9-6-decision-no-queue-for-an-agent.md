---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.6
chapter: design
pillar: distill
hypothesis: none
evidence:
  - packages/core/src/plane/procedures.ts
  - packages/core/src/visible.ts
supersedes: docs/log/2026-12-03-e9-6-decision-procedure-text-disclosure.md
---

**What.** The procedure queue is given only to a user-sourced actor who reads the item's scope as a member; any other actor gets an empty queue. The scan's findings are given with each entry, since each admission event's reason already carries them to every member.

**Why.** Review finding E9.6-2: an agent member was given a candidate's provenance, distill ref, sessions, tasks, confidence and validity, which the timeline withholds from it (visible.ts, R3-4). An empty queue is the simplest rule that gives it nothing more.

**Result.** A core test finds no entry, distill ref, session or task in the agent's answer; restoring the old filter fails it.

**Consequence.** The contract drops `disclosed`; the content is never null.

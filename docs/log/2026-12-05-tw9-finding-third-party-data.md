---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW9
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/interview.ts
supersedes: none
---

**What.** The review established that two questions invite other people's data: `collaborators` (names and what the person does with them) and `writing` (pasted messages).

**Why.** A person describing their work names colleagues; a pasted thread can hold others' words.

**Result.** Both hints now say so on every surface: "names and the work you do together only: nothing personal about them", and "your own words only: do not paste other people's messages". The answer is still recorded as the person's own words; the plane cannot tell a pasted message from a typed one.

**Consequence.** Content guards and consent apply as to any write; nothing more is claimed.

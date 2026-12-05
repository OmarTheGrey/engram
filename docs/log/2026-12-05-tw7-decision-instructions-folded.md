---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW7
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/instructions.ts
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/skill/engram/SKILL.md
supersedes: none
---

**What.** The twin tools' two instructions lines are one line that names no tool, shown when either is listed; `twin_fact`'s description carries its behaviour; the skill tells an agent that the person writes a fact themselves, with no command for the agent to run as them. Decided by the orchestrating session.

**Why.** The instructions were at 2,466 of 2,500 characters and the other descriptions at 6,494 of 6,500; the twin toolset has its own budget with room. The old `twin_fact` line said an update "waits as a candidate they accept", which no longer holds.

**Result.** Instructions 2,325 of 2,500; twin descriptions 485 of 2,000 (`twin_fact` 265); the rest unchanged at 6,494. The line: a twin profile fact you add is the twin's guess, never the person's statement, and never replaces the person's own fact.

**Consequence.** ADR 0060's amendment updated.

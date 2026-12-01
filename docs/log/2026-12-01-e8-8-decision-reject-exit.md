---
date: 2026-12-01
author: claude-agent
type: decision
card: E8.8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
supersedes: none
---

**What.** `engram review reject` exits 0 when the refusal is recorded, that is when its event's rule is `engram/approval/refused`, whether it retired a held candidate (allow) or denied a widening (deny); 1 otherwise. MCP's `memory_reject` reports an error on the same test.

**Why.** A refused widening is one deny event by design (ADR 0053 decision 6), so the decision alone would call a successful refusal a failure.

**Result.** Reading the rule of the answer decides nothing; the plane made the decision.

**Consequence.** If wrong, only the exit code moves.

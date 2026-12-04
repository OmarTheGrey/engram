---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.18
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/agent/kit.ts
  - packages/mcp/test/agent.test.ts
supersedes: none
---

**What.** memory_reject, memory_retain and a retiring memory_resolve_finding are two calls: a plan and a token bound to the tool, its exact arguments, the session and five minutes, then the act. Any attempt spends the token.

**Why.** The lead's amendment asks a safeguard for irreversible acts that needs no human; a token bound to its plan stops a call that changes the arguments between plan and act.

**Result.** Tested: a wrong, reused or expired token does nothing; a mutant that accepts any token fails.

**Consequence.** A closing supersede or conflict resolve takes no token: a close is a new version, not a retire.

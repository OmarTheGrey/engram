---
date: 2026-12-04
author: claude-orchestrator
type: decision
card: HOOK2
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0014-no-bypass.md
  - docs/decisions/0022-other-harnesses-through-mcp.md
supersedes: none
---

**What.** Card HOOK2's amendments to ADR 0014 (the shell check follows variables, globs, walks, links and computed text, under a work budget) and ADR 0022 (the hooks' timeout and Codex's readings) are accepted.

**Why.** The lead's instruction of 2026-12-03, "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me", and the request of 2026-12-04 that an agent use the whole platform through the MCP, which put key files in an agent's reach. An independent review and two verification passes found safety and precision findings; all were fixed, every probe is a test row.

**Result.** Both amendments read accepted. The threat model is stated: accidental reach and naive bypass, not an adversarial agent.

**Consequence.** The lead may overturn them.

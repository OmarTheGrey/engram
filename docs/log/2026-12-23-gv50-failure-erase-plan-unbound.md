---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tools/workspace.ts
  - packages/cli/src/tools/agent.ts
  - packages/cli/test/mcp-cli-tools.test.ts
supersedes: none
---

**What.** Item 4's stale-plan refusal could not be reached through `memory_erase`, the main interface. The tool's run asked the plane for its plan a second time just before POST /erase and sent that fresh wording, and the confirm step returned the plan only as text, so the token bound the arguments alone. An independent review showed it: a plan naming one item, a person-scope write, then the first token erased two items under a plan the person never saw.

**Why.** The served tests used a hand-made delegate-key client that sent a plan it held; no test confirmed a token after the scope moved.

**Result.** A failing test in `mcp-cli-tools.test.ts` reproduced it; the plan is now bound into the token and sent as shown, and the test passes.

**Consequence.** A plan-carrying tool binds what it rests on, not only its words.

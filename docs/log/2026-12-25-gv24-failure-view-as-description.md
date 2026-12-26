---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/view/src/govern.ts
  - packages/mcp/src/agent/tools.ts
  - packages/core/src/plane/read-reason.ts
  - packages/core/test/unit/plane/view-as.test.ts
supersedes: none
---

**What.** View as stated falsehoods about a named person. Given a false level or false scopes, the console and the tool said that person would be given two items, and the log kept only the person's id.

**Why.** The viewer describes the actor and nothing can check it. That was judged harmless because the answer stays inside the viewer's own read, but the sentence was about the person named, not about the description.

**Result.** The answer carries the description back; the words speak of an actor described as that id, level and scopes, say the server did not check it, and say that actor's own guard may rank these items below its cap. The read event records the level and the scopes.

**Consequence.** A membership that is no scope is refused, so the recorded clause always parses.

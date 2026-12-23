---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/view/test/rolled-up.test.ts
  - packages/ui/test/data.test.ts
  - packages/cli/test/tui/flows.test.ts
  - packages/cli/test/log-cut.test.ts
  - packages/pi-extension/test/attacks.test.ts
supersedes: none
---

**What.** The first fix pass added `rolled_up` to the explain route but only `memory_explain` read it. The inspector and the terminal interface said a rolled-up read's reason "predates the counted format", which is false, or a sentence where neither half held. `engram explain` and the pi tool printed no rows and nothing else. The new CLI and pi tests failed first, printing `0 explanations` and `[]`.

**Why.** The pass followed the route to one consumer, the MCP tool, and not to the shared view, the CLI or the pi extension, each of which reads the same answer.

**Result.** Fixed on every surface, with a view test, an inspector test through the real route, a TUI test and CLI and pi tests.

**Consequence.** A field added to a route's answer is traced to every surface that renders it.

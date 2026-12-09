---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/view/src/twin-ask.ts
  - packages/server/src/routes.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/src/commands.ts
supersedes: none
---

**What.** Card TW43, merged while this card was built, reads `POST /twin/ask`'s `answer` in card TW15's shape and prefers it over the label it builds, so the route change needed no surface change there; its `prose` seam stays empty, since an ask never returns prose.

**Why.** The two cards were built at once; round 3's addendum gave the route change to this card.

**Result.** On the rebase onto 05a54976, `twin_ask`, `engram twin ask` and their tests keep card TW43's layout (the head line, then the label), this card's own label-first lines dropped; the route's label passes TW43's binding check (read, path, person, asker, citations). A responder's prose reaches the asker through a channel (cards TW18, TW52, TW53), never through the ask's own answer.

**Consequence.** Card TW18 decides how a released answer reaches the asker's screen.

---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW12
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/cli/src/registry.ts
  - packages/cli/src/tui/screens/grants.ts
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/skill/engram/references/loops.md
supersedes: none
---

**What.** One route, `POST /twin/grants` (`acts: authority`): without `planned` the plan, with it the act. `engram grants --facet` is its own registry entry, "Grant a facet", beside `grants <itemId>`, so the item form and its goldens stay as they were; the grants screen gains a "Grant a facet" button that opens it. A grant names the semantic class unless it names one. `twin_grant_facet` joins the twin toolset as the authority actor. The skill gains a loop, with a new `facts:` line naming facts the person stated before it, since no tool states a fact as the person.

**Why.** One route keeps the plan and the act on the same checks; a separate entry gives the facet its own form. Every profile fact is semantic.

**Result.** Each surface tested; the inspector is left to card TW10.

**Consequence.** Card TW10 adds the profile screen's action.

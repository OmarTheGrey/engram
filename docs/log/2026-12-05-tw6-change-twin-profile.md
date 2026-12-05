---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW6
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/facets.ts
  - packages/core/src/twin/profile.ts
  - packages/server/src/routes.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/src/commands.ts
  - packages/view/src/profile.ts
  - "make test-one T=packages/core/test/unit/twin/profile.test.ts"
supersedes: none
---

**What.** Card TW6: the facet list and the fact record's check (`packages/core/src/twin/facets.ts`; Employee001's nine names and Memobase's work keys, ported as data), `twinProfile` over one `Plane.read` as the caller, `POST /twin/profile`, `engram twin profile`, `engram write --facet --key`, the MCP tool `twin_profile` in a new `twin` toolset, `facet` and `key` on `memory_write`, the skill, a TUI screen and an inspector panel.

**Why.** Twin had no view by facet of what a twin holds (`docs/research/twin/01-current-state.md`, G6).

**Result.** The acceptance test passes (9 cases), with property, route, CLI, MCP, view and e2e tests. Pilot-run code edited: `packages/core/src/index.ts`, `packages/core/src/twin/` (new), `packages/server/src/routes.ts`, `packages/server/src/contract.ts`. Registered bytes: none moved; `Plane.read`, `Plane.write`, the tag and the pi extension are untouched, the C7 snapshot test passes, `make test-invariants` passes; only the unregistered `h1-leakage` row moves.

**Consequence.** Cards TW7, TW10, TW12 and TW13 build on it.

---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW10
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/no-policy.test.ts
  - packages/view/src/twin.ts
  - packages/cli/src/tui/screens/twin.ts
supersedes: none
---

**What.** The TUI's no-policy guard, which walks `packages/cli/src/tui` and `packages/view`, failed eleven times on the first build: a reason carried as `title` and a list of dormant reasons as `dormant`, a policy id given the fallback "none", `Object.values` over the profile's facets, the readers' text kept in a row object, and a reason as another field's fallback.

**Why.** Its allowlist lets decision text be drawn, carried under its own field name, or given "" or "-" as a fallback, and nothing else.

**Result.** The reader's sentence is carried as `reason`, the dormant grants as the plane gave them, a missing rule as "-", the facets walked by name, the rows kept as strings, and the message and the reason drawn apart. The guard passes.

**Consequence.** None.

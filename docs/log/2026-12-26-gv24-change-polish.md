---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/pages.css
  - packages/ui/src/console/Id.tsx
  - packages/ui/src/console/parts.tsx
  - packages/ui/src/Queue.tsx
  - test/e2e/govern-polish.e2e.test.ts
  - docs/design/govern-console.md
supersedes: none
---

**What.** The earlier pages are drawn as the dashboards are: one table, one section, one heading and spacing scale, ranked buttons, one state label, short ids to copy, short intros. The queue puts what waits first with what is left; a read's long reason folds; the graph fits its frame.

**Why.** The lead: "console looks good but needs a bit more polish".

**Result.** No route, field or count changed, and no statement was lost: each moved to a disclosure. Two browser tests changed as asked, for the queue's order and the graph's list, closed at first. A refusal's reason is not folded, since it is what someone came to read. The reason to reject stays in sight, so Reject goes to it.

**Consequence.** Card GV24b builds on these parts.

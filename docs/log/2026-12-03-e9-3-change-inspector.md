---
date: 2026-12-03
author: claude-agent
type: change
card: E9.3
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/Knowledge.tsx
  - packages/ui/src/knowledge-data.ts
  - packages/view/src/knowledge.ts
  - packages/ui/test/knowledge.test.ts
supersedes: none
---

**What.** The inspector's Knowledge screens at `#/knowledge`: the sources, a source's lineage panel (items with their revision, versions, supersession links and the viewer's reads) and the open conflicts, each settled by a supersede or card E8.7's retire of the later item, each asking first.

**Why.** Card E9.3's goal; the view's labels are pure in `packages/view` so the TUI can share them later.

**Result.** 7 tests pass on the fixture workspace and the view's logic; the TUI guard `no-policy.test.ts` passes with the new view module.

**Consequence.** A backlog row records CLI and TUI parity.

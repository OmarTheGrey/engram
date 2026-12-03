---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.3
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/knowledge.ts
supersedes: none
---

**What.** A source is a provenance ref exactly as written, and an item derives from it when its ref is equal; its hashes are the revisions.

**Why.** Normalising paths or matching prefixes would guess at a writer's intent, which the plane cannot judge.

**Result.** `docs/a.md` and `./docs/a.md` are two sources; the fixture cites one path at two hashes, shown as revisions 1 and 2.

**Consequence.** If wrong, a surface may group refs for display; core's answer stays exact.

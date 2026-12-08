---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW46
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/temporal.ts
  - packages/core/test/unit/twin/temporal.test.ts
supersedes: none
---

**What.** `statedTimeBounds` keeps two false readings inherited from Graphiti's patterns: "Will Smith joined Acme" is read as a plan, since "Will" matches the future pattern without regard to case or role, and an agentive "by" ("set to be decided by the facilities team") is read as a deadline, so a later `valid_to` is dropped.

**Why.** The patterns are Graphiti's regular expressions, ported as the card asked; separating a name or an agent from a modal needs parsing the port does not do.

**Result.** Both readings were reproduced on the fixed branch; neither is changed in this pass.

**Consequence.** Card TW25 feeds model-extracted text to this helper and inherits both limits: a plan's window is widened, never narrowed, and each answer carries its reason for review.

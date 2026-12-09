---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW19
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/stylometry.ts
  - packages/core/test/unit/twin/stylometry.test.ts
supersedes: none
---

**What.** The style bound is the lowest leave-one-out `style_match` of the samples, less 10 points; a draft below it is marked in its stamp, never blocked. The mark rides on the stamp the route answers (`stamp.style`), and `packages/tag` is unchanged.

**Why.** Without the tolerance, five alike samples gave a bound of 97.7, and a plain draft four words shorter matched 96.5 and was marked (failure entry `bound-too-tight`). Five to forty samples understate a person's range. The card forbids changing `packages/tag`, whose stamp builder is TW15's.

**Result.** A plain draft passes; a loud one with emoji and capitals is marked.

**Consequence.** Measuring fidelity stays card TW37's proposal.

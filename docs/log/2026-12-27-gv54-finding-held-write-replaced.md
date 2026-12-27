---
date: 2026-12-27
author: claude-orchestrator
type: finding
card: GV54
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/ceiling.test.ts
  - packages/core/src/policy/diff.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** A stricter policy can allow one thing a looser one refuses: a less trusted source replacing a person's write while it is held for review.

**Why.** The ceiling property was run at 60,000 cases, ten times its usual depth, and failed once, at case 50,986 (seed 224178094). `trust.protect_trusted` shields active items; under the policy that asks for review the write is not active yet.

**Result.** The replacement is held too, under its own source, so nothing lands without a reviewer, and invariant 8, which speaks of active items, holds. The ceiling's comparison says nothing of this case.

**Consequence.** The property and the comparison's own words now name the exception. Whether a held item should be shielded is GV54's item 22.

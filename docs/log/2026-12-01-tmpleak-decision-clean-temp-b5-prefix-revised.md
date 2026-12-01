---
date: 2026-12-01
author: claude-agent
type: decision
card: TMPLEAK
chapter: design
pillar: research
hypothesis: none
evidence:
  - scripts/clean-temp.ts
  - scripts/test/clean-temp.test.ts
supersedes: docs/log/2026-12-01-tmpleak-decision-clean-temp-b5-prefix.md
---

**What.** `make clean-temp` also cleans `engram-b5-*` folders (LongMemEval's probe), the fifth prefix, under the same rules as the other four.

**Why.** The orchestrator's decision of 2026-12-01, after the finding that `engram-b5-*` leaked the same way through `conditionSession` (its count is in `docs/log/2026-12-01-tmpleak-finding-leftover-count.md`). The finding's four prefixes were the card's scope; the fifth is the same leak with the same contents.

**Result.** The prefix test lists five prefixes; the removal test removes an `engram-b5-*` folder holding pi's empty stores; the command prints a count per prefix. Mutation: dropping the prefix fails three tests.

**Consequence.** Every prefix whose leak the card fixed is cleaned.

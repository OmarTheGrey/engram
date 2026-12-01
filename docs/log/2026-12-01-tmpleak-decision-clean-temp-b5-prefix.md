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
supersedes: docs/log/2026-12-01-tmpleak-decision-clean-temp-four-prefixes.md
---

**What.** `make clean-temp` also cleans `engram-b5-*` folders (LongMemEval's probe), the fifth prefix, under the same rules as the other four.

**Why.** The orchestrator's decision of 2026-12-01, after the finding that `engram-b5-*` leaked the same way through `conditionSession` (2,586 folders on the lead's machine). The finding's four prefixes were the card's scope; the fifth is the same leak, and the same contents.

**Result.** The prefix test lists five prefixes; the removal test removes an `engram-b5-*` folder holding pi's empty stores; the command prints a count per prefix, `engram-b5-` among them. Mutation: dropping the prefix fails three tests.

**Consequence.** Every prefix whose leak the card fixed is now cleaned.

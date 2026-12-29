---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/whole-log-answers.test.ts
  - packages/core/test/unit/audit/report-work.test.ts
supersedes: none
---

**What.** Of 17 faults planted in the new code, three slipped past its first tests.

**Why.** Each new test must be seen to fail.

**Result.** The generator never retired an item twice under different rules, nor had someone lint an item its owner later withheld; and no test damaged a log between a stepped check's last page and its end. A case for each now catches all 17. A fourth attempt was itself mistaken: a chain row deleted after its page was read is not caught, and cannot be, which is the limit the page states.

**Consequence.** That limit is written where a reader of the page sees it. Nothing else changes.

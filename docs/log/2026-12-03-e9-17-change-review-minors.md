---
date: 2026-12-03
author: claude-agent
type: change
card: E9.17
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/dogfood.md
  - packages/core/src/dogfood.ts
  - packages/core/src/oracle.ts
supersedes: none
---

**What.** Review E917-5 to E917-11 fixed: the oracle's header lists its known gaps (an approver refused only for its source or as a confirmer; review in person and role scopes); limit 3 no longer claims a lint checks a document path; the weekly lint runs over the person scope, and lint findings are said to count under `by_op.lint`; the twin's "Never" names a second server on the default log; the ask and the refusal are said to exit 1; a `read_ttl` key counts reads past a ttl apart from `read_scope`.

**Why.** Each was a statement the code did not bear out, or a key that misnamed what it counted.

**Result.** Format 5 gains one key; format 4 counts are unchanged (the twin's ttl read is still `read`, only its `--detail` wording names the ttl).

**Consequence.** Nothing else.

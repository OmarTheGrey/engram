---
date: 2026-12-05
author: claude-orchestrator
type: change
card: LD4
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - scripts/check-absorbed.ts
  - scripts/test/check-absorbed.test.ts
  - "make lint-docs"
supersedes: none
---

**What.** `make lint-docs` no longer refuses a licence in `docs/absorbed.md`.

**Why.** ADR 0064: with the licence list lifted, a card that records an AGPL or non-commercial source would otherwise fail the check that exists to keep the record.

**Result.** Before: a row whose licence was outside ADR 0037's eight failed, and CC-BY-4.0 passed for data only. After: every row still needs a licence id, a full commit hash, a mode and landed paths that exist; a copy, and now any row with a licence outside the permissive list, needs a `NOTICE` entry naming its source and a landed path. MIT-0 joins the permissive list, as ADR 0063 decided. The check's sixteen tests pass, the red fixture still reports thirteen problems, and main's register passes unchanged.

**Consequence.** AGENTS.md rule 16 and the absorption convention say the same.

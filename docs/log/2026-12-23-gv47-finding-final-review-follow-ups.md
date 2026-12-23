---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV47
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - docs/log/2026-12-23-gv47-change-review-fixes.md
  - research/analysis/judge_check.py
  - packages/runner/src/judge-check.ts
  - packages/runner/scripts/run.ts
supersedes: none
---

**What.** The final review found nothing blocking; seven points remain.

**Why.** (1) The fix pass's change entry cites a dangling commit; the failing tests are the commit before the fixes. (2) It says no pilot-run code was edited, but `run.ts` gained `--source-run` and the Makefile's `run` recipe `JC_SOURCE_RUN`; the reviewer found `make -n run` on `pilot-h1.json` and `rn1-gatemem-probe.json`'s replay unchanged. (3) `refusal_leak_items` checks distinct ids only, so a repeated id passes. (4) `rule_table` still draws its streams by sorted condition, not `_place(c)`. (5) A `JC_SOURCE_RUN` folder outside the repository is recorded as an absolute path that would reach `gv-judge-check.json`. (6) The census arm reading belongs in a decision entry. (7) The quoted lead's words were checked against the round's handover: a verbatim extract.

**Result.** Recorded; the card merges.

**Consequence.** A later card takes (1) to (6); (5) before the live run.

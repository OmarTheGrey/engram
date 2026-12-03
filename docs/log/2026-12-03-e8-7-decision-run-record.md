---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/lint.ts
  - packages/server/src/routes.ts
  - packages/core/test/unit/plane/findings-review.test.ts
supersedes: docs/log/2026-12-03-e8-7-decision-resolved-derivation.md
---

**What.** `Plane.lint(..., { recordRun: true })` appends, before its findings, one `lint` event with no item under `engram/lint/run` naming the scope and the lints that ran; the findings projection clears an earlier finding of a named lint over that scope, and the `/lint` route asks for the record.

**Why.** Review finding E8.7-2: a clean run left no trace, so a finding whose cause went away through another item or the policy stayed open forever. No schema change: the record is an ordinary lint event (rule 5).

**Result.** A duplicate whose original was retired, and a class mismatch the relaxed policy no longer finds, clear on the next run; a run that reports it again keeps one open. Off unless asked: the registered research call sites never pass it, and h1-gate-mutation-audit and h1-leakage reran byte for byte.

**Consequence.** ADR XXXX decision 2; the contract test now expects the record first.

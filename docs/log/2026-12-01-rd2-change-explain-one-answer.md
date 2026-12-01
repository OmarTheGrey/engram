---
date: 2026-12-01
author: claude-agent
type: change
card: RD2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/actor.ts
  - packages/server/src/app.ts
  - packages/server/test/errors.test.ts
  - packages/ui/src/data.ts
  - packages/core/test/counterexamples/refusal-disclosure.test.ts
supersedes: docs/log/2026-11-28-e8-16-finding-explain-403-404.md
---

**What.** Explain refuses another actor's read with the error, name and message an unknown read id gets: `ExplainDeniedError` is now an `UnknownReadError`, the server answers both 404 `not_found`, and `explain_denied` leaves the error codes.

**Why.** A 403 for another's read against a 404 for an unknown one told an asker that the read id existed (card E8.16's finding).

**Result.** Core, HTTP (`errors.test.ts`) and MCP give one answer word for word but the id; the inspector shows its line on a 404 as it did on a 403. `make api` regenerated `sdk/openapi.json`, `sdk/ts` and `packages/ui/src/api`.

**Consequence.** ADR 0009 (decision D5) and ADR 0027 (decision 6) gain dated amendments. The invariants file is untouched: its check that the refusal is an `ExplainDeniedError` still holds.

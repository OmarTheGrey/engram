---
date: 2026-12-03
author: claude-agent
type: finding
card: E1.6c
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/log.ts
  - packages/core/src/log/verify.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** `engram log verify` and `engram log checkpoint` pin one `--key`, while `verify-receipt` takes several; after an operator key rotation (card OKP), every checkpoint signed under the old key, stored or held, makes verify FAILED for an honest operator.

**Why.** Found by the review of card E1.6c ("Outside the branch"); it predates the card, since `judge` refuses any signature under a key other than the pin.

**Result.** Not changed here: the fix widens `VerifyOptions.pin` to a set and the CLI flag to a repeatable one, which is a card of its own.

**Consequence.** A backlog row in `docs/tasks/backlog.md`: `log verify` and `log checkpoint` take one `--key`.

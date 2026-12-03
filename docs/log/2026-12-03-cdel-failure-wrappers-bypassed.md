---
date: 2026-12-03
author: claude-agent
type: failure
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/plane/crash-windows.test.ts
  - packages/core/test/model/trace-replay.test.ts
supersedes: none
---

**What.** After the purge moved to `deleteIf`, 14 core tests failed (crash windows D1 to D3, V6, V7, three ERASE-RES tests, six trace replays).

**Why.** Their doubles override `delete` with a fault, a pause or a replay point, and inherit the fake's `deleteIf` through `Object.create`, so the purge skipped the double.

**Result.** Each double now wraps `deleteIf` with the same fault or point; all 14 pass, and the trace replay matches the committed traces again.

**Consequence.** ADR 0059, decision 7; the risk is written in the card.

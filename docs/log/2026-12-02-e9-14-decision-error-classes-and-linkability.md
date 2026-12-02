---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
supersedes: none
---

**What.** Settled, for E9.14-8: a store's error is reported by its class, and the receipt's note says its time and counts link it to whoever knows who left when.

**Why.** A store's message can name a path or a record key; carrying the date only would lose what a verifier checks.

**Result.** The receipt keeps the offboarding's time to the millisecond, as the log does.

**Consequence.** Nothing.

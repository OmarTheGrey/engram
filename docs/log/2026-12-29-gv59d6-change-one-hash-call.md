---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/chain.ts
  - packages/core/test/property/chain-bytes.test.ts
  - packages/core/test/helpers/chain-before.ts
  - "make speed ENTRY=\"cli/log verify\""
supersedes: none
---

**What.** The chain's leaves, links and tree nodes are hashed in one call each, and its canonical form is built without lists of its members.

**Why.** A log's every entry is hashed three times when it is verified, and a hash object was made for each.

**Result.** An event's record and its hash take about half the time, and verifying the baseline's log of 100,000 events about 3.4 seconds in place of 5.4, on a busy PC, the two versions run in turn. Three thousand generated values a test, bad hexadecimal and odd surrogates among them, give the bytes the frozen copy gives.

**Consequence.** The verification, the checkpoint, the audit report, the receipt and both cuts gain alike. The mutant of a link that leaves out the hash before it follows its line.

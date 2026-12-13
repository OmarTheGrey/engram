---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GOVERN-PLAN
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV11.md
  - docs/tasks/GV17.md
  - packages/core/src/crypto/digest-key.ts
supersedes: none
---

**What.** A fixed-size fingerprint structure makes the sentence check's cost independent of hidden items, not of hidden partitions.

**Why.** ADR 0073 decision 4 asked that the check's cost not grow with hidden content.

**Result.** The check must test a sentence against content the asker may not read, which differs per asker, so the fingerprints are kept per scope and level partition. A structure of fixed size per partition reads the same bits whatever the items in it, but the number of partitions outside an asker's reach still varies. The decision is written as stated in ADR 0073 decision 4 and in cards GV11 and GV17, and the digest key's wrapped or apart storage (`digest-key.ts`) carries over.

**Consequence.** Card GV31's declared list and card GV26's case name the partition count.

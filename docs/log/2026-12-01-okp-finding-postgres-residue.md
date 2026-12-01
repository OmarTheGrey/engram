---
date: 2026-12-01
author: claude-agent
type: finding
card: OKP
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** A rotation does not remove old wrapped bytes on Postgres: the updated rows' old versions stay as dead tuples, which a vacuum does not zero, and archived write-ahead log keeps them.

**Why.** Postgres rewrites a row as a new version.

**Result.** Only destroying every copy of the old key reaches them; ADR 0051's amendment for card OKP, item 6, states it.

**Consequence.** Nothing to build; the operator's destruction of the old key is the guarantee.

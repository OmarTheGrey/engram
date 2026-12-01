---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.13
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** The verification's V-2: the erasure mode is a plane's, not the log's.

**Why.** Sealing is set per handle; a handle cannot be turned off (V-1), but a new handle on the same log, opened with another policy and no key provider, does not know the log is sealed.

**Result.** Such a handle writes person-scope content in plaintext and does not refuse a write into a shredded scope. No surface supplies a provider today, so only a programmatic caller can make a sealed log.

**Consequence.** A backlog row: the opener refuses a log whose `data_keys` holds a row unless shred and its provider are given; ADR 0051's amendment, item 3, states it.

---
date: 2026-12-01
author: claude-agent
type: finding
card: ERASE-RES
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
supersedes: none
---

**What.** Under shred a sealed store still holds each item's provenance hash, here the fact's strict content hash, in plaintext: Mem0's metadata and Letta's frontmatter carry it, and git keeps it.

**Why.** The seal covers the content only (ADR 0051, decision 4); the hash is ADR 0051's caveat for guessable content.

**Result.** The shred row counts those hashes as residue in Mem0's files and Letta's history, while the canaries' text is not found there.

**Consequence.** Sealing the provenance hash in a store would be a later card's, with the same field sealed in the log.

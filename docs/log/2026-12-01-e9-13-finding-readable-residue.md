---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.13
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
supersedes: none
---

**What.** What stays readable after the key is destroyed: provenance hashes and erase events' kept hashes (plaintext by design), whatever an unsealed store keeps (Mem0's files 139, Letta's git objects 160, the MCP file's two left records), and what left the person scope by decision.

**Why.** The task asked the result to show it.

**Result.** In the shred row these are the only residue left; no canary text is found in the log's tables or bytes, or in the sealed files store.

**Consequence.** A per-store wrapper for Mem0 and Letta, or keeping provenance hashes out of the store's frontmatter, are open cards.

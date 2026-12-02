---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/src/log/merkle.ts
supersedes: none
---

**What.** The redaction manifest's Merkle root is RFC 6962's (`log/merkle.ts`) over one leaf per redacted event and per erase event, each its kind, seq and chain link, then the chained manifest's own link.

**Why.** The card asks for a Merkle root over the redaction manifest; lethe's root duplicates odd nodes and covers raw rows.

**Result.** The leaves are content-free and survive redaction (the chain hashes salted commitments). Any change to which events were redacted, or to their chain entries, changes the root; the verifier recomputes it from the log.

**Consequence.** Inclusion proofs per event can be added later without changing a receipt.

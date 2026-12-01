---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** The blocker is fixed by a plane-set mark, not by refusing such content at the gate as the review's smallest fix proposed.

**Why.** Refusing it would turn legitimate content (a note quoting an envelope) into a deny, and would still leave the shape deciding; the mark makes the shape irrelevant in the log.

**Result.** Prefixed content is ordinary content in every scope; the store, which cannot carry the mark, opens only a person scope's records in the sealed form and refuses by adoption one that does not open, a hand-written one included.

**Consequence.** If a store-side mark is wanted, the files frontmatter would need a field outside the item schema.

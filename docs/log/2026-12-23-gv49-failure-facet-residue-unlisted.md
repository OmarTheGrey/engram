---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/facet-commit.ts
  - packages/core/src/receipt.ts
  - docs/decisions/0010-retention-retires.md
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** The second review: the fix pass committed, for every erased copy, the facet the copy held, whatever it was, under the log's first digest key. That key is never shredded and, under redaction, sits unwrapped in the log, so anyone holding the log or a backup could test from about nine names which facet each erased version held, facets never withheld included. ADR 0010 and item 8 of ADR 0051, which list what survives erasure, and the receipt's limits did not name it.

**Why.** The commitment was designed for its reader, the recount, and not weighed as an erasure residue.

**Result.** Seen failing first: a test that an erased employment fact, a facet never withheld, is committed as none. Now only a withheld facet is committed; both ADRs carry an amendment and the receipt names the residue.

**Consequence.** A key holder separates only the withheld facets from none.

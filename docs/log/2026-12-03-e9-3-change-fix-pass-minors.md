---
date: 2026-12-03
author: claude-agent
type: change
card: E9.3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/knowledge.ts
  - packages/server/src/contract.ts
  - packages/view/src/knowledge.ts
  - make api-check
supersedes: none
---

**What.** Review findings E9.3-3, -6, -7 and -8: `proposal` is null unless the close was written; E8.7's three leftover "ADR XXXX" comments read ADR 0055; a lineage version carries its own provenance ref, labelled as another source's when it differs; a core test pins which versions omar, ada and the grantee eve are shown.

**Why.** Each was a statement the code or the label made that was not true in every case.

**Result.** Mutant F2 (the proposal on a deny) is killed by a test where the gate denies a tool-sourced close; `make api` regenerated the contract.

**Consequence.** None further.

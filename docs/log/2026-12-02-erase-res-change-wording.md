---
date: 2026-12-02
author: claude-agent
type: change
card: ERASE-RES
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/offboard.ts
  - research/scripts/h3_erasure_residue.py
supersedes: none
---

**What.** Review finding ERASE-RES-5: under shred a sealing store's report carries one history line (its versions are sealed and no longer open) in place of the advice to erase them there; the script's docstring says a config without erasure gives the redaction row, not card X19's bytes.

**Why.** Both lines read as advice the second withdrew; X19's committed bytes no longer come out.

**Result.** The Letta sealed test asserts the advice is gone under shred; it stays under redaction.

**Consequence.** None.

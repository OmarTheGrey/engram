---
date: 2026-12-01
author: claude-agent
type: change
card: ERASE-RES
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/bench/src/residue/check.ts
  - packages/bench/src/residue/stores.ts
  - packages/bench/test/residue/check.test.ts
  - research/scripts/h3_erasure_residue.py
  - research/tests/test_h3_erasure_residue.py
supersedes: none
---

**What.** The residue check adopts each person scope once after the offboardings, and under shred reads and writes Mem0 and Letta through their sealing wrappers.

**Why.** The purge happens at adoption, which the check never ran, and the shred row measured Mem0 and Letta unsealed.

**Result.** Each store handle offers its wrapper (`seal`); each outcome carries `adoptions` (listed, refused, left), passed through by the script. On SQLite and the MCP file, 20 persons: 22 listed, 22 refused, 21 left (20 at a ref a team item holds, and the record whose store refuses the delete). The check's tests: 17 pass, Mem0 and Letta under shred and redaction among them; the script's: 7.

**Consequence.** Both residue rows are rerun (their measurement entries).

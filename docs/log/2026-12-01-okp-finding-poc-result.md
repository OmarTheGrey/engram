---
date: 2026-12-01
author: claude-agent
type: finding
card: OKP
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - packages/core/test/unit/crypto/rotate.test.ts
supersedes: none
---

**What.** The rotation's effect (the old key opens none of the log's wrapped keys after it) is shown by tests, not by a proof-of-concept result file.

**Why.** The card asked for tests and the rerun of the residue row; a result with a MANIFEST row, register section and page was not in its scope.

**Result.** No MANIFEST row added.

**Consequence.** The orchestrator may ask for one (a rotation step in the residue check under shred).

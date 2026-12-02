---
date: 2026-12-01
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/operator-key.ts
supersedes: none
---

**What.** `rotate` makes the new key itself at `--out` (which must not exist), checks the log's keys before writing it, removes it if the rotation fails with nothing wrapped under it, and never deletes the old key file.

**Why.** One step cannot leave the log under a key that is on no disk; a file cannot be deleted securely, so destroying the old key is left to the operator, as the output says.

**Result.** A key made elsewhere cannot be rotated to.

**Consequence.** Nothing.

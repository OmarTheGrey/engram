---
date: 2026-12-02
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
supersedes: none
---

**What.** Verify-receipt with no key named over a log holding wrapped keys answers as before (the subject unchecked), and is not refused as the opener refuses such a log.

**Why.** A verifier may be a third party without the operator key; card E9.14 designed unchecked for what it cannot check, and refusing would hide every other check.

**Result.** With a key named it is checked like the opener's: a key the log was rotated away from is an error, exit 1.

**Consequence.** Nothing.

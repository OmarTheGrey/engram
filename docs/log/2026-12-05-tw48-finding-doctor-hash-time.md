---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW48
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/doctor.ts
  - packages/cli/test/doctor.test.ts
  - packages/model/src/local.ts
supersedes: none
---

**What.** `engram doctor` hashed the 2.5 GB weights on every run where they were present, about 15 seconds.

**Why.** Found by the review.

**Result.** A full hash now writes a sidecar beside the file, `<file>.verified.json`, with its size, modification time and sha256. Doctor, and every load in packages/model, trust it while the file's size and time match and the pinned hash is the same, and hash again otherwise; `engram doctor --rehash-models` forces it. Doctor says which it did. Tests hold the sidecar, its refusal after a rewrite, and the flag.

**Consequence.** A run's load also skips the hash after the first.

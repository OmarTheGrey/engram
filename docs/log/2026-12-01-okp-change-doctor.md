---
date: 2026-12-01
author: claude-agent
type: change
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/doctor.ts
  - packages/cli/test/operator-key.test.ts
  - packages/cli/test/doctor.test.ts
supersedes: none
---

**What.** `engram doctor` has an `operator key` check: none configured, or the file, the key's id and algorithm and the log's live, shredded and wrapped digest keys, by SELECT queries only; never the key.

**Why.** The goal asks doctor to say whether a provider is configured and its id.

**Result.** It fails when the policy shreds or the log holds wrapped keys and none is named, when the file cannot be used, and when the log's keys are under another key: 3 tests; mutants making the other-key and the shred cases pass are killed.

**Consequence.** The doctor list test names the check after `digest key`.

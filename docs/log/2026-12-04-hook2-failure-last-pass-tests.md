---
date: 2026-12-04
author: claude-agent
type: failure
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/no-bypass-hook2-verify.test.ts
  - packages/core/test/unit/no-bypass-hook2.test.ts
  - packages/core/src/no-bypass/computed.ts
supersedes: none
---

**What.** Four slips in the last pass: the listing counter spent itself on folders that do not exist, a template literal held a bad `\x` escape, the probe `ln -s /c/Users up` names a Windows drive the posix-path test cannot read, and two mutants first survived (tee removed from the sinks, `[char[]]` removed from one list).

**Why.** Each a construction error.

**Result.** Only listed folders count; the test uses forward slashes; the drive probe moved to a Windows test; a tee-as-sink test and a `[char[]]` test without `-join` kill the two mutants.

**Consequence.** None.

---
date: 2026-12-01
author: claude-agent
type: finding
card: TMPLEAK
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - scripts/clean-temp.ts
  - packages/runner/src/longmemeval-probe.ts
  - packages/pi-extension/test/attacks.test.ts
supersedes: docs/log/2026-12-01-tmpleak-finding-b5-and-test-files.md
---

**What.** The leftover count, taken once: on 2026-12-01 at about 18:25, in the lead's temporary folder, `ls -d <prefix>* | wc -l` (Git Bash, read only) found 48,638 `engram-rn1-*`, 18,658 `engram-b4-*`, 24,372 `engram-d3-*`, 12,222 `engram-s05-*` and 2,586 `engram-b5-*` folders, 106,476 in all. A `find` over the first four counted 103,890 `.pi-agent/auth.json`, 103,686 `models-store.json`, 1,446 lock folders, 285 `control.txt` and seven `ran<N>.txt`.

**Why.** Card X23's finding and the backlog row gave earlier, smaller snapshots (about 90,000); runs on the machine add folders all day, so a count needs its date and method.

**Result.** LongMemEval's probe (`engram-b5-*`) leaked the same way through `conditionSession`; the marker files are attacks.test.ts's.

**Consequence.** `make clean-temp` covers all five prefixes and the marker files; this entry is the count the card and the other entries cite.

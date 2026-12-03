---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/replay.ts
  - packages/core/test/replay/snapshots.test.ts
supersedes: none
---

**What.** A seq point is the log after that event, judged at its prefix's head (the highest ts folded). A time point is the longest prefix whose events all carry a ts at or before it, judged at that time. Defaults: a day before now and now (the read's access time). A time after now or a seq past the last event is 400.

**Why.** An event appended with a backdated clock must not fold into a state that never held it; the prefix head is the log's own clock at that seq, as `accessTime` judges reads. History only: a request names no time of its own beyond what it asks about (card RV5).

**Result.** The sides name their seq and time, which reads and the timeline already disclose.

**Consequence.** An empty prefix (seq -1, or a time before the first event) holds no item.

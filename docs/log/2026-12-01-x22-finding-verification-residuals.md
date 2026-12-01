---
date: 2026-12-01
author: claude-agent
type: finding
card: X22
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/journal.ts
  - packages/runner/src/spend-cap.ts
supersedes: none
---

**What.** Two low residuals the verification named stay as they are. N3: the journal writes a call to usage.jsonl and then to the spend root, so a process killed between those two synchronous writes leaves that one call out of the root (a resume finds the spend file present and imports nothing). N4: the spend file's name hashes the host and the resolved run folder, so a resume through another spelling of the path, a moved folder or a renamed host imports the folder's calls again, over-counting.

**Why.** The first is a window of microseconds and at most one call; the second only ever counts more.

**Result.** Recorded here and in the module comment's reasoning; no change.

**Consequence.** OpenRouter's credit balance stays the check of record.

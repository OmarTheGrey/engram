---
date: 2026-12-01
author: claude-agent
type: decision
card: TMPLEAK
chapter: design
pillar: research
hypothesis: none
evidence:
  - scripts/clean-temp.ts
  - scripts/test/clean-temp.test.ts
supersedes: none
---

**What.** `make clean-temp` keeps any prefixed folder in which anything was modified within the last hour, whatever it holds, and reports it as kept.

**Why.** The machine runs several agents' test suites at once; a session running now has a folder with the same prefix, and deleting it would break that run. An hour is far longer than one session (a probe takes seconds) and costs only a later rerun.

**Result.** The recent test keeps a recent folder, a recent folder with `control.txt`, and an old folder whose store was just written.

**Consequence.** Run it again later to catch folders kept as recent.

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

**What.** `make clean-temp` judges and removes each folder inside its own catch. ENOENT with the folder gone means another process removed it: skipped and counted. Any other error keeps the folder and lists it with its code. The report always prints. An error exits 3, ahead of a refusal's 1, since a rerun may clear it and a refusal needs a person.

**Why.** Review finding TMPLEAK-1: an unreadable folder or a probe removing its own cwd mid-run aborted the run with a stack trace, no report and exit 1, the refusal code. Errors and races are planted through an injected file-system seam (`Io`), so the tests need no timing.

**Result.** The EPERM, racing-deleter, failed-removal and exit-code tests pass, and the `icacls` test prints the report and exits 3.

**Consequence.** The command finishes over a temporary folder that live runs are using.

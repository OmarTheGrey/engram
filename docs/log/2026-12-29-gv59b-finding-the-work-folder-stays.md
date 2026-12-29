---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/run/lock.ts
  - packages/perf/README.md
supersedes: none
---

**What.** After a run the harness leaves its worlds in the system's temporary folder: 4.25 GB in 47,000 files once the middle size is made on both backends.

**Why.** They are kept so that a stopped run goes on. Among the files are API keys, a signed token and an operator key, made for those worlds alone and good for no other log.

**Result.** `make speed CLEAN=1` removes the folder. It must be named engram-speed, no run may have it, and everything in it must be what the harness makes: else nothing is removed, and what is not its own is named.

**Consequence.** The folder is kept until the frozen products' entries are timed, then removed.

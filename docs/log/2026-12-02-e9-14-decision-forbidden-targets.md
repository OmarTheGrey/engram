---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
supersedes: none
---

**What.** Settled, for E914V-1: the files a receipt may not replace are the SQLite log, its `-wal` and `-shm` and the --key file; erase takes no checkpoint file, so none is named.

**Why.** These are the files the erasure and its evidence depend on; a Postgres log has no file here.

**Result.** Compared by real path, or the folder's real path and the name when the file does not exist yet, lower-cased on Windows and macOS.

**Consequence.** A later flag naming another file adds it to the list.

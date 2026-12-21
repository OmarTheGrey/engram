---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/tests/test_freeze.py
supersedes: none
---

**What.** Probe P12d: a deviation entry reading "Not a deviation of research/analysis/h1.pyx" was accepted for a change to `research/analysis/h1.py`, and an entry that was untracked, or edited after its commit, was accepted too.

**Why.** Each differing path was looked for as a substring of the entry's body, and the entry was read from the working tree without asking git about it.

**Result.** A path must appear whole: not inside a longer path or name (`h1.pyx`, `h1.py.bak`, `x/research/...`), closing punctuation allowed. The entry must be committed: tracked, and unchanged against HEAD, staged or not; outside a git repository it is refused. Seven tests failing on the old code, and three showing closing punctuation still names a path.

**Consequence.** A deviation is on record in history before the run that names it.

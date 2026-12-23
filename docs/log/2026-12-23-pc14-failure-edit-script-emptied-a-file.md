---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC14
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/f2_figure.py
supersedes: none
---

**What.** A small Python script that rewrote `research/scripts/f2_figure.py` in place passed an invalid `newline` argument to `Path.write_text`; Python truncated the file before raising, and a rerun read the empty file and wrote it back empty. Separately, the shell tool refused one PowerShell command whose quoted text held a parent-folder path, so that step was moved into a script file; and an earlier .NET file call resolved a relative path against the main checkout and left an empty, untracked `research/analysis/freeze.py` there, found by the closing status check and removed.

**Why.** The script was written in a PowerShell here-string, where the escape for a newline reached Python as two characters.

**Result.** The file was written again in full and its tests pass; nothing was committed in between.

**Consequence.** Edit scripts on this machine go into files written whole, not here-strings, and check the target's size before rerunning.

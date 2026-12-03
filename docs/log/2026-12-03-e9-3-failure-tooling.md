---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.3
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - research/scripts/leakage.py
supersedes: none
---

**What.** The mutation script crashed twice on Windows' console encoding, and the leakage script was first called without its required `--out`.

**Why.** Python decoded vitest's output and printed to the console as cp1252; leakage.py takes `--out`.

**Result.** The script read and printed UTF-8; the row was rerun with `--out research/results/h1-leakage.json`. No file was left changed.

**Consequence.** None.

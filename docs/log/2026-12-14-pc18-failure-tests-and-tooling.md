---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_residual_leaks.py
  - research/tests/test_h2_coprimary.py
supersedes: none
---

**What.** Three slips on the way, each fixed before the implementation commit. E8's test forbade an output key named `hypothesis` (meant for LongMemEval's reply field), which the table's own `hypothesis: H1` tripped; the forbidden set now names `tool_calls`. H2's first planted generator drew C2 and C5 apart, so a planted "both hold" case gave p near 0.03, not the known answer; C5 is now C2's outcome with planted refusals. A PowerShell `Set-Content -Encoding utf8` rewrite put a byte order mark on a test file, stripped at once.

**Why.** A test with a known answer needs the answer planted exactly; Windows PowerShell 5.1 writes UTF-8 with a mark.

**Result.** The tests pass; the acceptance commit's two test lines changed are named here.

**Consequence.** Files are edited with the editor tools only.

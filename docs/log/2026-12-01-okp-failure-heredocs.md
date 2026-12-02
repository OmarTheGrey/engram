---
date: 2026-12-01
author: claude-agent
type: failure
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
supersedes: none
---

**What.** Two Bash heredocs holding Python with apostrophes failed to parse (`unexpected EOF while looking for matching`).

**Why.** The machine's known pitfall.

**Result.** The edits were rerun as Python files written with the Write tool; nothing was half-applied.

**Consequence.** Nothing.

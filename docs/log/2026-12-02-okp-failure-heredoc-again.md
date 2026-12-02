---
date: 2026-12-02
author: claude-agent
type: failure
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/crypto/keys.ts
supersedes: none
---

**What.** A Bash heredoc holding the core fix's Python failed to parse once more (`unexpected EOF while looking for matching`).

**Why.** The machine's known pitfall; the Python held apostrophes.

**Result.** Rerun from a Python file written with the Write tool; nothing was half-applied.

**Consequence.** Nothing.

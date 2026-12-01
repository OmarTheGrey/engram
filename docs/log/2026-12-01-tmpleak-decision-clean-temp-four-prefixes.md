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
  - docs/tasks/TMPLEAK.md
supersedes: none
---

**What.** `make clean-temp` keeps to the four prefixes card X23's finding names; `engram-b5-*` (LongMemEval's probe) is not cleaned, though the fix stops it leaking.

**Why.** The card's scope names four prefixes, and a command deleting by name prefix should delete no more than it was asked to.

**Result.** The test asserts the four prefixes and that `engram-b5-*` folders are untouched.

**Consequence.** A fifth prefix is a one-line change to `PREFIXES` if the lead asks; see the finding on `engram-b5-*`.

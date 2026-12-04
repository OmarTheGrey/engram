---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/src/skill.ts
  - packages/mcp/test/skill-registry.test.ts
supersedes: none
---

**What.** A mutant removing the template's check that a file is one of the references survived the tests.

**Why.** The template's pattern already admits only `[a-z0-9-]+.md` names, and a name outside the folder cannot be spelled; a missing file throws at read.

**Result.** The check is defence in depth, an equivalent mutant for every URI the pattern admits. The killed mutant (prompts listed whatever the session lists) fails the trimmed-session test.

**Consequence.** None.

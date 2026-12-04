---
date: 2026-12-04
author: claude-agent
type: change
card: HOOK2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0014-no-bypass.md
  - docs/tasks/HOOK2.md
supersedes: none
---

**What.** ADR 0014 gains a dated amendment of 2026-12-04, proposed by card HOOK2 for acceptance under the lead's delegation: the four rules, the R3-13 correction, the costs, the false-positive budget, and what stays out of reach.

**Why.** ADR 0014 owns the shell check (ADR 0022 owns the hooks, which change no code here), and the brief asks for the rule and its costs written down.

**Result.** The amendment replaces three earlier stated limits: variables inside paths, a `cd` to a variable, and removing the home folder from a hook's session.

**Consequence.** The lead's delegation accepts or amends it at merge.

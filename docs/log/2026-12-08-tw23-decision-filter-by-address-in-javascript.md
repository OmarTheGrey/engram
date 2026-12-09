---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW23
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/readers/git.ts
  - docs/tasks/TW23.md
supersedes: none
---

**What.** The git reader reads every non-merge commit and decides whose each is in JavaScript, by its author address through core's `authorship`, instead of the card's `git log --author=<email>`.

**Why.** `--author` matches a regular expression against name and address together, so `dana@example.org` also matches `xdana@example.org` and its dots match any character; exact, case-free matching on the address is core's rule, and one read serves several addresses.

**Result.** Other people's messages pass through memory but are never staged, cached or logged; the acceptance test checks a colleague's messages reach no event.

**Consequence.** Memory grows with the whole history, as the limits entry of 2026-12-08 records.

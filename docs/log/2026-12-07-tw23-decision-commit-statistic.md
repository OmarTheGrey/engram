---
date: 2026-12-07
author: claude-agent
type: decision
card: TW23
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/ingest.ts
supersedes: none
---

**What.** The commit statistic counts the person's non-merge commits per folder, cut to four segments, and per UTC calendar year, stating only counts of three or more.

**Why.** The card names the shape of the sentence but not its grain. One or two commits in a folder are not evidence of expertise, a year matches the card's example, and four segments keep a package's subfolders apart without splitting on every file. An address is the person's only by `--email`, defaulting to the repository's `user.email`, since git lets anyone write any address.

**Result.** The sentence is "Authored N commits touching PATH in YEAR, in the git history of REPO." Merges are left out, and a co-authored commit is its author's.

**Consequence.** Another grain is one constant in core and a new decision entry.

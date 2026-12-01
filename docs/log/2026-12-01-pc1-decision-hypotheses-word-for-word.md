---
date: 2026-12-01
author: claude-agent
type: decision
card: PC1
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - docs/tasks/PC1.md
supersedes: none
---

**What.** H1 to H5's fields are kept word for word, including H1's dates (1 to 8 December, four shards) and its Gate C read-out, and a paragraph at the head of Hypotheses declares those dates and read-outs void for this thesis; dates outside the fields (header, Benchmarks, Models, the proposed section) were rewritten.

**Why.** The card says to keep each hypothesis's text unchanged and lists the text of H1 to H5 under Must not move, while its goal removes the old dates. Editing a registered field would break the first; leaving the dates unmarked would break the second.

**Result.** No line of a registered field changed (`git diff` touches only the head, Benchmarks, Models, Statistics' new opening, the new section and the proposed section).

**Consequence.** If the lead prefers the dates struck from H1's Stopping rule, that is a one-line edit before the tag.

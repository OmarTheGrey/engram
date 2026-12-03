---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.3
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/log/2026-12-03-e9-3-decision-card-restated.md
  - make lint-docs
supersedes: none
---

**What.** The first commit's log entry had 156 words, over the limit of 150, and was committed because the lint's exit was lost in a pipe.

**Why.** `make lint-docs | tail` returns tail's status.

**Result.** `make lint-docs` failed: "body has 156 words, at most 150 allowed"; a second commit trimmed it.

**Consequence.** The lint is run on its own before each docs commit.

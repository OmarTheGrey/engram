---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW23
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/readers/git.ts
  - packages/ingest/src/readers/gh-reviews.ts
supersedes: none
---

**What.** Limits of the git and review readers the review found and the fix pass left open.

**Why.** Each costs more than its risk at this card's size.

**Result.** The whole history is read into memory in one `git log` (a buffer of up to 512 MiB). A file name git quotes in C style (one holding a control byte, a double quote or a backslash, which `core.quotepath=off` still quotes) is counted under its quoted folder. Within one run, the same words in a session and in a commit message, or in a commit and a review comment, are staged twice: each source is planned on its own, and the dedup knows only earlier runs' rows. Others' review comments are never cached, so `--include-others` offers them again on every run, where the gate decides again.

**Consequence.** A later card may stream the log and cache external rows.

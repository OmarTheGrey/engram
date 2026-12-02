---
date: 2026-12-02
author: claude-agent
type: change
card: OKP
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/operator-key.test.ts
supersedes: none
---

**What.** Review finding OKP-6: a CLI test edits the last digest key's wrapped bytes so the rotation passes the command's check and fails inside its transaction, and asserts exit 1, no `--out` file, the data keys and the events unchanged, and a `--to` file kept.

**Why.** Every earlier refusal test was caught before the key file was made, so the cleanup was untested.

**Result.** Replacing the cleanup with a no-op now fails 1 of the 13 CLI operator-key tests.

**Consequence.** Nothing.

---
date: 2026-12-01
author: claude-agent
type: failure
card: E8.8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - test/e2e/approvals.e2e.test.ts
supersedes: none
---

**What.** The credential e2e test timed out on its first run.

**Why.** Navigating the same page from `/` to `/#key=...` was a same-document navigation, so the page's entry did not run again and never read the fragment.

**Result.** The address step now opens a fresh page; all six tests pass.

**Consequence.** Nothing in the page changed.

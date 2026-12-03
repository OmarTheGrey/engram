---
date: 2026-12-03
author: claude-agent
type: failure
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/CDEL.md
  - docs/decisions/XXXX-conditional-delete.md
supersedes: none
---

**What.** The card's review found two important and nine minor findings (CDEL-1 to CDEL-11), all fixed in the fix pass.

**Why.** I claimed every double overriding `delete` wrapped `deleteIf`, having fixed only those whose tests failed; Letta answered "deleted" and committed a delete over a file recreated after the rename; the write-back and the log re-check on the conditional path had no test; recovery restored judged tombstones, ran once per instance, and its fallback could overwrite on Windows; mcp-memory left copy lines; the meta-test missed "absent"; a store with list and read differing purged nothing silently.

**Result.** Each fix has a test that fails without it (mutation-checked); see the change and decision entries of the fix pass.

**Consequence.** The review's verdict was no blocker.

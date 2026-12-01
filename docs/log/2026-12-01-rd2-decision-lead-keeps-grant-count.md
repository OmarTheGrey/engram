---
date: 2026-12-01
author: claude-agent
type: decision
card: RD2
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0047-by-id-read-and-scope-list.md
  - packages/tag/src/tag.ts
  - docs/tasks/backlog.md
supersedes: docs/log/2026-12-01-rd2-decision-grant-reached-counts.md
---

**What.** The lead decided on 2026-12-01, asked whether a text read should keep counting the items a grant names the reader on that the filter removes: "Keep the count".

**Why.** The count reaches condition C5's prompt through the memory tag's `filtered` attribute, so changing it would move registered prompts and cassette keys; ADR 0047 already keeps it as decision D5's accepted disclosure for a text read.

**Result.** Unchanged in code. A known limit: an expired grantee, or one whose grant names another class, learns from a text read's `filtered` count and its categories that items once granted to it still exist. The backlog row "A text read's grant-reached counts" records it.

**Consequence.** RD2's withholding covers the out-of-reach count only; the leak suite compares the expired grantee's read with a workspace holding the items granted to her.

---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW23
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/test/git.test.ts
  - packages/core/src/ingest.ts
supersedes: none
---

**What.** The git reader staged a commit's whole message, trailers included, so a Co-authored-by, Reviewed-by or Signed-off-by line put another person's name and address into an import row.

**Why.** Core's secret screen exempts addresses in trailer lines on purpose (finding E2.9-8, so ordinary commit text is not held), which let them through here.

**Result.** The review's probe found the colleague's address in the event log, the store and the source cache. Core's `commitMessageBody` now drops a last paragraph, not the subject, whose every line is a trailer as git reads one; a paragraph with any prose line is kept, as git keeps it. The acceptance test stages a commit with three trailers and finds neither address in the log nor the cache.

**Consequence.** A trailer inside prose stays, and the person reviews it before accepting.

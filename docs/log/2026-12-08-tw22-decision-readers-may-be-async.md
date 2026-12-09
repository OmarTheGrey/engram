---
date: 2026-12-08
author: claude-agent
type: decision
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/reader.ts
  - packages/ingest/src/sources.ts
supersedes: none
---

**What.** A reader's `read` may now answer a promise, and `readSources` is async; card TW21's five readers are typed `SyncReader` and answer at once as before.

**Why.** postal-mime 4.2.1, which the card names, parses only asynchronously (`PostalMime.parse` returns a promise); no synchronous entry exists in its source.

**Result.** The walk still reads one source at a time as it finds it, so a large folder still streams. Card TW21's tests changed only to await the read (`readers.test.ts`, `review.test.ts`), plus `received: 0` in one expected skip count and the two pinned parsers in the dependency-closure test; all 60 ingest tests pass.

**Consequence.** `scanSources` in the CLI is async; its two callers await it.

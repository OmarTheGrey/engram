---
date: 2026-12-08
author: claude-agent
type: decision
card: TW22
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/mail.ts
  - packages/ingest/src/redact.ts
supersedes: none
---

**What.** A mail body is cut at the first attribution ("On ..." ending in "wrote:" within three lines), signature delimiter, Outlook separator or header block, or forwarded block, and every line above it starting with `>` is dropped. A third party's identifier becomes `[<kind>-<n>]`, numbered in first-seen order within one batch; the person's own becomes `[me]`.

**Why.** The card asks for stable pseudonyms per batch and for only the person's own words; a counter per kind reads plainly and no guard rule matches it, so the screen then stages the row.

**Result.** For the mail, calendar and chat readers only, the redactor runs before the screen, so such a row is staged with pseudonyms instead of skipped (card TW21's skip still holds for the session readers). The cache keeps the staged text, so core's span check holds.

**Consequence.** Names are not redacted; the documents say so.

---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/stage.ts
  - packages/ingest/src/readers/ics.ts
supersedes: none
---

**What.** An event another person organised that the person accepted (her address among its PARTSTAT=ACCEPTED attendees) is staged as her own record: "Accepted a calendar event from <start> to <end>, with <n> attendees.", valid for the window, none of the organiser's words, which stay a received row.

**Why.** The card reads "ical.js for events the person organised or accepted, as commitments with validity windows"; an acceptance is her commitment, the words the organiser's.

**Result.** The reader puts the accepting addresses on the record as `accepted_by`; the stage plan asks core's `authorship` whether one is hers, then drops the field from every record, so no address is staged or cached. A test stages the fixture's accepted vendor call.

**Consequence.** Leaving accepted events out, as before, was the alternative, rejected since the card names them.

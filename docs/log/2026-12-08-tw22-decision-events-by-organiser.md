---
date: 2026-12-08
author: claude-agent
type: decision
card: TW22
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/readers/ics.ts
  - fixtures/ingest/mail/calendar.ics
supersedes: none
---

**What.** A calendar event's author is its organiser; an event with no organiser is the calendar owner's own. An event another person organised and the person accepted is read as the organiser's words.

**Why.** The card stages "events the person organised or accepted, as commitments", but an accepted event's summary was written by its organiser, and ADR 0063's decision 4 makes another person's words `external`, never grantable. A reader also does not know who the person is: core's authorship decides that from `--me`.

**Result.** Her own events are staged as `import` with their window (start as `valid_from`, end as `valid_to`); an accepted one only with `--include-received`, as `external`. Attendees are a count on the record, never a name or address in its text.

**Consequence.** A future card may state an accepted event as a `tool` statistic of her own (ADR 0063, decision 4).

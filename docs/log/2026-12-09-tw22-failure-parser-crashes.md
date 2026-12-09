---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/test/mail.test.ts
  - packages/ingest/src/mail.ts
  - packages/ingest/src/readers/ics.ts
supersedes: none
---

**What.** Two inputs crashed a scan or a stage. postal-mime 4.2.1 throws "Maximum MIME nesting depth of 256 levels exceeded" on a deeper message, and the mail readers did not catch it. ical.js 2.2.1 parses `DTSTART:notadate`, then throws "invalid date-time value" when the event's start is read, inside the per-event mapping.

**Why.** Each reader caught only the errors of its own checks.

**Result.** A message postal-mime refuses is an UnknownFormatError: an EML file is refused by name, an mbox counts the message in `skipped` and reads the rest. An event ical.js cannot map is skipped and counted, and the calendar's other events are read. Three tests cover them: an EML 300 levels deep, an mbox holding one, and `DTSTART:notadate`.

**Consequence.** No input file can take a stage down through these two libraries.

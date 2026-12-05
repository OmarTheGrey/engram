---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW31
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/tasks/TW31.md
  - docs/bundle.md
  - docs/decisions/0063-the-employee-twin.md
  - packages/cli/src/import/bundle.ts
supersedes: none
---

**What.** The card's two choices, taken as recommended by the orchestrating session under the lead's instruction of 2026-12-03: `external` content is a class of its own, which `--portable` leaves out; and the class goes on each row, so the bundle is version 2.

**Why.** Another person's words are neither provided nor observed by the person, and a portable copy must not adversely affect others (Article 20(4)). The version 1 reader takes a row of exactly `item` and `events` and a six-field header, so a class on the row is a format it would refuse; a class kept outside the rows (a side file, a header map from id to class) would split one row's facts across two places.

**Result.** Version 2 rows and header; the importer reads both, each strictly with its own fields, and refuses a header whose class counts differ from its rows'.

**Consequence.** None for the presets.

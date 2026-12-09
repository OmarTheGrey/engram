---
date: 2026-12-07
author: claude-agent
type: change
card: TW46
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/temporal.ts
  - packages/core/test/unit/twin/temporal.test.ts
supersedes: none
---

**What.** A review of card TW46 before its pull request found seven issues, all fixed. The stated-time rule could return a window ending before it starts, and threw on a timestamp without a Z: both now leave the window unchanged with a reason. Names keep every Unicode letter, so Arabic names match; a blank name matches nothing; candidates are indexed once (`buildNameIndex`); the signature test pins its values; and L5's Jaccard is no longer re-exported from core.

**Why.** Graphiti returns the inverted window and empties non-Latin names; TW25 feeds model-extracted dates and the team's own names.

**Result.** The acceptance test passes with five new cases, one each for the inverted window, an offset timestamp, Arabic names, blank names and the index.

**Consequence.** The register row states the departures.

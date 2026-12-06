---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW-HANDOVER
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/roadmap.md
  - research/results/MANIFEST.md
supersedes: none
---

**What.** Where the Twin plan stands on 2026-12-06, main at da95fb41. Merged with an independent review each: TW1 (#245), TW38 (#247), TW3 (#249), TW4 (#250), TW21 (#253), TW6 (#255), TW31 (#257), TW48 (#259), TW9 (#260), TW39 (#262), TW7 (#263), TW61 (#265), TW5 (#266), TW40 (#268). Before merging TW40 the orchestrating session reran `make lint-docs`, `make api-check`, the acceptance, keyed-fact and delegation tests (22 passed) and `research/scripts/leakage.py`, whose output equalled the committed h1-leakage hash, 6b56d6ca. TW40's three moved rows name its squash commit (#269).

**Why.** A record of what is built before the work passes to other hands.

**Result.** Of cards TW1 to TW12, seven are merged (TW1, TW3 to TW7, TW9); five are not started.

**Consequence.** The pilots' price finding still waits for the lead: the first model's input price rose about ninefold, and the spend cap converts with the old ratio.

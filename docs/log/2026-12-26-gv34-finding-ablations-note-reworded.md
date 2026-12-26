---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV34
chapter: results
pillar: govern
hypothesis: none
evidence:
  - research/results/gv-ablations.json
  - research/configs/ablations.json
  - research/scripts/ablations.py
supersedes: none
---

**What.** gv-ablations rerun by its script after one note was reworded. New sha256 6c2516fa.

**Why.** Card PC17 wrote that its 187 audience probes were asked as their asker alone "since no audience can be named yet". This card adds one to the guard, so the reason was no longer true. It now says that no audience was named in that run.

**Result.** Compared value by value with the file before: of 1,329 values three differ, the note, the script's hash and the combined hash. No figure moved. The run still names no audience. The agent building card GV21 got the same bytes on a tree above this one.

**Consequence.** What the guard returns on these probes when told who is present is not measured. It would change a registered table's inputs, so it is a card of its own, GV60, with the question to the lead.

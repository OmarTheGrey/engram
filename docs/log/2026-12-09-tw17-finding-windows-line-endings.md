---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - biome.json
  - packages/pi-extension/test/__snapshots__/twin-answer-off.tools.json
supersedes: none
---

**What.** Python's text mode on Windows writes CRLF, and `biome check --write` over a package reformats a JSON file snapshot.

**Why.** Files edited by a short script failed biome's formatter until their line endings were LF; the option-off snapshot, written by the base code, was reformatted by biome and then no longer matched.

**Result.** Every script edit now writes with `newline='\n'`; the snapshot was restored from the acceptance commit and excluded in `biome.json`, as the core goldens of cards TW11, TW16 and TW40 are.

**Consequence.** None.

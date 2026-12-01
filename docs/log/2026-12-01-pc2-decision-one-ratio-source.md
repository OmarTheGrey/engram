---
date: 2026-12-01
author: claude-agent
type: decision
card: PC2
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - research/configs/pilot-roster.json
  - research/tests/test_pilot_roster.py
  - "uv run pytest research/tests/test_pilot_roster.py"
supersedes: docs/log/2026-12-01-pc2-decision-ratio-format-for-x22.md
---

**What.** `research/configs/spend-ratios.json` is the one source of the ratios the cap counts. The roster keeps its own ratios as derived from its listing, and a test holds each at most the matching entry there.

**Why.** X22's finding asks PC2 to drop its ratios or bound them, so the two cannot drift. Dropping them would leave the roster without the derivation its tests check against pi-ai's catalogue; a bound keeps both and lets X22's file only count more, never less.

**Result.** The test checks, per roster entry, an entry at its model and pinned endpoint, equal catalogue prices, each paid part's ratio no higher than X22's, and ratio 0 there for a free model. It fails without PC2's entries, and on a raised ratio or a missing endpoint.

**Consequence.** X22 reads only `spend-ratios.json`.

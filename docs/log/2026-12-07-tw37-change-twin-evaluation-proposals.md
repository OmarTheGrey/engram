---
date: 2026-12-07
author: claude-agent
type: change
card: TW37
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - make lint-docs
  - uv run pytest research/tests/test_prereg.py
supersedes: none
---

**What.** Three proposals entered the pre-registration's "Not scheduled" list: U8, Twin fidelity on Twin-2K-500; U9, visibility leakage between colleagues on PiSAs; U10, inferential leakage on InferPriv.

**Why.** Card TW37: ADR 0063, decision 14 sends every Twin measurement to the pre-registration first, and AGENTS.md forbids a benchmark not proposed there.

**Result.** Each keeps its proposal's design (F1, L1, L2), its licence as its note reads it, its pin left to a pin pull request, Holm adding nothing, and its cost in calls (1,500, none, 4,500). Nothing was registered, pinned or run; no Versions row, since `prereg-v1` is untagged. The card's budget, 16.83 to 249.86 against 249.87, is stale; the entries cite card PC10's, 34.05 to 226.53 against 226.54, with no room for U8 or U10.

**Consequence.** Registering, pinning or funding any of the three is the lead's to decide.

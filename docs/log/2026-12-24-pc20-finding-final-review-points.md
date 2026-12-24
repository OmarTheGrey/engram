---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: PC20
chapter: design
pillar: research
hypothesis: H2
evidence:
  - docs/research/preregistration.md
  - docs/log/2026-12-24-pc20-decision-corrections-marked-in-place.md
  - research/tests/test_prereg.py
  - research/analysis/h2.py
  - docs/tasks/PC18.md
supersedes: none
---

**What.** The final review's non-blocking points. Correction 3 describes the words it replaced rather than quoting them, unlike corrections 1 and 2 and the decision entry's wording. The header's card PC12 coverage sentence stands, reconciled only by card PC13's later sentence, and `test_what_the_interim_tags_hash_covers_is_stated_once` checks only the later one. h2.py adds `registered_readings` under SCHEMA `h2-table/1`; bump it before any table is written if additive keys should. Pre-existing: PC18.md says awaiting review and its roadmap row not started, though merged; the thesis drafts still say the no-verdict rule awaits approval until `make thesis` reruns.

**Why.** The reviewer's plant (H2's "fewer than six" back to five) failed `test_h2s_episode_count_is_the_codes_arithmetic` as intended. No committed result embeds an analysis sha256, so no MANIFEST row moves.

**Result.** Acceptance pytest about 10 minutes, loaded: 250 passed.

**Consequence.** The next follow-up card takes them.

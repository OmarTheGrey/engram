---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW15
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - research/configs/crosswalk.json
  - docs/readings/litreview/eu-ai-act-twin-transparency.md
supersedes: none
---

**What.** The Article 50 quotes were checked against the 2024 Official Journal text only; the Omnibus (Regulation (EU) 2026/1744) was not reread for Article 50 here.

**Why.** The crosswalk's config hashes two texts and fetches them only online; this card ran under `ENGRAM_OFFLINE=1` on cached copies (from another worktree's `.engram/upstream/legal`, each hashing to the config's sha256), and no copy of the Omnibus was at hand.

**Result.** The reading note read both texts on 2026-12-05 and found the parts of 50(1), (2) and (5) it quotes the same in both, and that the Omnibus adds Article 111(4), a period until 2 December 2026 for 50(2) for systems on the market before 2 August 2026. The config's `amended_by` and the README say this and where it comes from.

**Consequence.** A later crosswalk pass with the network can hash the Omnibus as a third source.

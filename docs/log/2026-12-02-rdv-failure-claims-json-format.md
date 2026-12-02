---
date: 2026-12-02
author: claude-agent
type: failure
card: RDV
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/configs/claims.json
  - make lint
supersedes: none
---

**What.** After the claims ledger update, `make lint` failed once on `research/configs/claims.json`.

**Why.** The edit script rewrote each "sources" array on one line. Biome's formatter wraps one that is longer than its line width (`erasure-residue-shred`'s, with README.md added).

**Result.** `pnpm exec biome check --write research/configs/claims.json` wrapped it. After that, `make claims-ledger CHECK=1` reported the ledger current, and `make lint` passed.

**Consequence.** Nothing. The ledger's bytes did not change, since the script reads the JSON and not its layout.

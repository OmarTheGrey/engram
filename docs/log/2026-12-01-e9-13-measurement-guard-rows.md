---
date: 2026-12-01
author: claude-agent
type: measurement
card: E9.13
chapter: results
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/configs/gate-mutation-audit.json
  - research/configs/h3-erasure-residue.json
  - research/results/h1-gate-mutation-audit.json
  - research/results/h3-erasure-residue.json
  - fixtures/mutants/I4-rebuild-skips-first.json
supersedes: none
---

**What.** The MANIFEST rows this card's change can reach, rerun alone: the gate mutation audit and card X19's residue check.

**Why.** The guard: no registered or unregistered row moves unless the card names it.

**Result.** After the review fix pass and the merge of main, each row alone, sha256 as in MANIFEST: quint trace replay `07be0d26`, consent gate `3b0a06f4`, audit report `d5038406`, drift fixture `579fa43d`, gate mutation audit `842da604` (the rebuild mutant rewritten; 32 of 34 killed, as committed), and card X19's row `aa620ac7`, main's sha after the merge (before it, `45b037c2`, also unchanged). After the verification's fixes and the second merge of main (#191 to #201), again each alone: card X19's row `aa620ac7` and the gate mutation audit `842da604`, as in MANIFEST.

**Consequence.** Both rows stay as committed; the remaining rows are left to the orchestrator's `make test-repro`.

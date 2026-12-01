---
date: 2026-12-01
author: claude-agent
type: finding
card: PC4
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - README.md
  - docs/research/positioning.md
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
supersedes: none
---

**What.** README.md and `docs/research/positioning.md` still describe the full-size programme ADR 0054 replaced: H1's live runs from 1 December as four shards, Gate C's go-or-pivot on 13 December, Holm across five primary p-values, and, in the positioning's claim section, live runs that start on 2026-12-01.

**Why.** Card PC4 read both files for claims above their tier. These sentences are schedules and designs, not evidence claims, so no phrasing refuses them, and ADR 0054 assigns the rewrite to cards PC1 and PC9.

**Result.** Left unchanged in this card. The ledger records the confirmatory tests and the governance tax's measurement as not shown, and `h4-stores` as a design property.

**Consequence.** Cards PC1 and PC9 rewrite them; until then ADR 0054 is the authority where they disagree.

---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** The coordinator's deep run (`ENGRAM_DELEGATION_RUNS=1500`) failed the facet property's Postgres vacuity floor; rerun on the base, 61f7d30b, without card TW62.

**Why.** To tell a regression of this card from a floor too tight for its run count.

**Result.** The base fails the same way: `agentFacetDenials` 14 against a floor of 15 over 300 Postgres runs (`delegatedFacetGrants` 51). The floor is a twentieth of the runs; this property meets it only on average. Pre-existing, not this card's.

**Consequence.** Left for card TW12's owner; this card does not change the floor.

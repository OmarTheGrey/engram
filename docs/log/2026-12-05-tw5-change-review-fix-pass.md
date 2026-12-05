---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW5
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - fixtures/mutants/I11-import-ignores-importer.json
  - biome.json
  - "make test-invariants"
supersedes: none
---

**What.** The review fix pass of card TW5 closes the independent review's findings.

**Why.** The review found a counterexample, a vacuous read clause, a carve-out, a judge run as the wrong actor, uncovered routes and no frozen mutant.

**Result.** All closed: both counterexamples pinned on the frozen first generator; words are their first speaker's for every actor; colleagues share items with Dana and HR reviews widenings (mutation M1 caught); the grant judge runs as the acting actor (M3 caught); supersede, keyed facts, interview answers, the MCP import tool, retain and approvals are generated, and a table test compares every content route's delegate call with a model key's (M2 caught); mutants I10, I11 and CK; a biome override; stale invariant counts.

Pilot-run code edited: none; no file under `packages/*/src` changed.

Registered bytes: only `h1-gate-mutation-audit` moved, by its new mutants (its `measurement` entry).

**Consequence.** None for the presets.

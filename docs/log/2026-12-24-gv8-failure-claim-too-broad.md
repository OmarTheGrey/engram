---
date: 2026-12-24
author: claude-orchestrator
type: failure
card: GV8
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - docs/architecture.md
  - packages/core/test/property/timing-parity.test.ts
supersedes: none
---

**What.** The card's written claim was too broad. architecture.md listed "their owners' withholds and pauses" among the hidden state the guard's work ignores, and guard.ts said only two log-wide bits fell outside the claim. Neither held for a person reached only through grants: that person's facet withholds are read whatever they cover.

**Why.** The property's hidden part added only item withholds of hidden items and a pause by a person wholly out of reach, so it never generated the case; the wording followed the generator.

**Result.** Seen failing first: the new arm with no allowance for the facet rows failed at once on SQLite (guard, cold: 11 rows against 12). The claim now lists item withholds of items out of reach and withholds and pauses of persons out of reach, and states the channel.

**Consequence.** A stated limit gets a generator arm that exercises it, not only prose.

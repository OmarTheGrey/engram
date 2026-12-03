---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
  - packages/core/src/plane/write.ts
  - packages/core/test/unit/plane/findings-review.test.ts
supersedes: docs/log/2026-12-03-e8-7-decision-core-builds-version.md
---

**What.** A resolve records the item's provenance actor at the less trusted of the item's kind and the kind the gate judged; move and add provenance are judged at the less trusted of the item's kind and the resolver's source, retire at the resolver's own.

**Why.** Review finding E8.7-4: resolving recorded an agent's text as the resolver's own words, erasing the model kind and carrying model content out of a person scope past ADR 0026. A close and ADR 0049 decision 4 keep provenance.

**Result.** An agent's item stays model-kind on add provenance (the lint fires again unless the model is named); its move to a team is denied under `engram/write/source-isolation`; a non-owner's retire keeps the owner as provenance actor.

**Consequence.** ADR XXXX decision 4; the e2e now names the model.

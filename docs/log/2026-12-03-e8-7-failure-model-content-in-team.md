---
date: 2026-12-03
author: claude-agent
type: failure
card: E8.7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/findings.test.ts
supersedes: none
---

**What.** The first core test seeded a model-sourced item in team:platform for missing provenance; the write was denied, so the finding never existed and seven tests failed.

**Why.** Model content cannot leave a person scope without a gate pass (`engram/write/source-isolation`).

**Result.** The item moved to the owner's person scope; the fixture workspace puts dana's agent's note in person:dana for the same reason.

**Consequence.** Missing provenance is shown to the scope owner only in both fixtures.

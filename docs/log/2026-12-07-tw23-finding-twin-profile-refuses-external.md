---
date: 2026-12-07
author: claude-agent
type: finding
card: TW23
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/pi-package/profiles/twin.yaml
  - make test-one T=packages/ingest/test/git.test.ts
supersedes: none
---

**What.** The twin profile's person scope does not admit the `external` source, so a colleague's review comment staged with `--include-others` is denied by the gate.

**Why.** The card says the person scope of `twin.yaml` takes every source, but its write rule lists user, document, tool, import, model and compaction only.

**Result.** The acceptance test stages two own comments as `import` and offers one colleague's as `external`; the gate denies it with "source external is not allowed in person scope", and the stage exits 1. The policy was left unchanged.

**Consequence.** For the lead: whether the twin profile should admit `external` in the person scope is a policy change of its own, not part of this card.

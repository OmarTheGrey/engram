---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/ingest.test.ts
  - packages/core/policies/medium-trust.yaml
supersedes: none
---

**What.** `--include-received` (and card TW23's `--include-others`) stage `external` rows, which the gate denies in a person scope under strict, medium, permissive and the twin and knowledge profiles: none lists `external` there, so each received row is denied and the stage exits 1. The review said every shipped policy; medium-trust is the exception, its `trust.unattested_floor` needing a person scope that takes `external`.

**Why.** The flag looked like a working option, but under the default it writes only deny events.

**Result.** The documents say so, the report names the count and the policy, and a CLI test pins the deny under each of the five and the admission under medium-trust. No policy changed; `twin.yaml` is card TW30's.

**Consequence.** Card TW30 decides whether the twin profile admits received words.

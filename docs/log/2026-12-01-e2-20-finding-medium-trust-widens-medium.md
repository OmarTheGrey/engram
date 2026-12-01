---
date: 2026-12-01
author: claude-agent
type: finding
card: E2.20
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - research/results/h1-policy-cases.json
  - "node packages/cli/src/main.ts policy diff --candidate packages/core/policies/medium-trust.yaml"
supersedes: none
---

**What.** The medium-trust preset is not within medium: it widens medium at exactly one place, write.person.allowed_sources, where it admits `external`.

**Why.** Card E2.11 (ADR 0040) built medium-trust as medium with both trust floors on, which reads as stricter. It also lists `external` among the person scope's sources, so that floored unattested writes land. That is a write medium refuses outright.

**Result.** `engram policy diff --candidate packages/core/policies/medium-trust.yaml` exits 1 with one widening: "the candidate admits external in person scope, which the ceiling does not". The reverse diff, medium within medium-trust, widens at trust.protect_trusted and trust.unattested_floor. The two are incomparable under the ceiling, not ordered (h1-policy-cases.json, pairs).

**Consequence.** For the lead: reading medium-trust as medium plus protection only is wrong. External content a caller attests as external now lands in a person scope, which medium denies. Medium-trust is no registered condition; nothing is changed here.

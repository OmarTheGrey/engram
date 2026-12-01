---
date: 2026-12-01
author: claude-agent
type: finding
card: E2.20
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/policy/cases.test.ts
  - "node packages/cli/src/main.ts policy diff --candidate packages/core/policies/medium-trust.yaml"
supersedes: docs/log/2026-12-01-e2-20-finding-medium-trust-widens-medium.md
---

**What.** Medium-trust widens medium at three places, not one: write.person.allowed_sources (it admits `external`), trust.protect_trusted, and trust.unattested_floor.

**Why.** The superseded entry counted only the write gate. With protect_trusted on beside medium's evicting budgets, a sweep by a less trusted source leaves a more trusted overage active, which medium's sweep evicts (review E2.20-8). Under protect_trusted the floor changes the kind a write's eviction runs at, so it may take another victim.

**Result.** The unit test names the three paths. Medium against medium-trust widens at both trust options. The two are incomparable (h1-policy-cases.json, pairs).

**Consequence.** For the lead: reading medium-trust as medium plus protection only is wrong on two counts. External content lands in person scopes, and a sweep keeps trusted items over a budget. Medium-trust is no registered condition; nothing is changed here.

---
date: 2026-12-01
author: claude-agent
type: failure
card: OKP
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/operator-key.test.ts
supersedes: none
---

**What.** `make lint` failed once on the formatter in one test file.

**Why.** A line biome joins was split.

**Result.** Formatted; `make lint` clean.

**Consequence.** Nothing.

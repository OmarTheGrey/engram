---
date: 2026-12-03
author: claude-agent
type: change
card: E9.17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - fixtures/dogfood/knowledge/clean.json
  - fixtures/dogfood/knowledge/approved.json
  - packages/core/test/unit/dogfood-knowledge.test.ts
  - Makefile
supersedes: none
---

**What.** Nine fixture logs under `fixtures/dogfood/knowledge/`: a clean two weeks driven through the real Plane under the Knowledge profile, the same with a teammate's lawful approvals, and seven seeded logs, each the clean log plus one planted allowed event: a candidate read before approval, a read outside the validity window, a tool's and a model's output landing in org, a writer approving her own team candidate, a team write landing active, and an episodic record in the team.

**Why.** The card asks for a seeded violation of each Knowledge rule and a clean log, regenerable and checked.

**Result.** The test generates every file (fixed ids, every call timed) and checks the committed bytes; `ENGRAM_UPDATE_FIXTURES=1` rewrites them, which `make fixtures` now runs. A rerun left `git status --short fixtures` empty.

**Consequence.** A change to the plane's events under the Knowledge profile shows as a fixture diff, regenerated on purpose.

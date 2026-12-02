---
date: 2026-12-02
author: claude-agent
type: failure
card: ERASE-RES
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/model/replay.ts
  - research/results/h1-quint-trace-replay.json
supersedes: none
---

**What.** After the purge's re-read (ERASE-RES-1), five trace replay tests failed: one random trace and four scenarios diverged at an adoption's purge.

**Why.** The replay harness stops every store call at a point and maps each stretch to one model step; the model has no read before the purge's delete, so the new read became a step the trace does not have. I had run only the erasure tests before the whole project.

**Result.** A handle inside an adoption now reads with no point of its own, so the read runs in the stretch from the refusal to the delete, as an offboarding's read runs inside `obDelete`. The 226 replay tests pass and the row's bytes are unchanged (sha256 `e57b83a4...`). The model does not show the re-read's benefit: in it, an edit after the check is still deleted.

**Consequence.** Modelling the re-read in `specs/commit.qnt` is left to a later card.

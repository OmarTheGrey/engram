---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: PC17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/bench/test/ablation-unreachable.test.ts
  - packages/bench/scripts/ablations.ts
supersedes: none
---

**What.** The card asks that no file outside `packages/core/test/` import the filter-after-rank build, and names a measuring script in `packages/bench/scripts/` that must run it. The script is the one exception, with the test that checks it.

**Why.** Both cannot hold as written. What the rule protects is a shipped build, so the test proves that instead.

**Result.** The files reached from every package's sources, the pi project files and the SDK hold no ablation file, and outside the bench and runner packages none of core's test or bench files. Nothing imports the script. The projection override is set by no source. A policy or guard request with an ablation's name is refused, and no flag or environment variable has one.

**Consequence.** A later import of the folder from a source fails the test.

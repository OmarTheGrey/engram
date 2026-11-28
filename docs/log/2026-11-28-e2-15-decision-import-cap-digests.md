---
date: 2026-11-28
author: claude-agent
type: decision
card: E2.15
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/policy/trust-registered.test.ts
  - packages/core/test/counterexamples/trust.test.ts
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** The import cap moves two test digests on purpose, medium's and permissive's in trust-registered.test.ts, and the GH-38 lattice expects an import writer recorded at the cap.

**Why.** The lead's answer of 2026-11-28 requires that no registered result moves, not that no code path changes; no registered condition writes as `import` (adoption has its own cap), and the orchestrator accepted it on condition the reruns show it.

**Result.** Diffed against the cap disabled: in step r1-import only the recorded kind (import to tool) and its provenance note differ; every decision and rule id is the same. Strict's digest first moved too (deny to allow, since strict's team rule admits tool and not import); the gate now keeps a refusal at the attested import, and strict is byte for byte as before. The MANIFEST reruns are in `2026-11-28-e2-15-measurement-guard-rows.md`.

**Consequence.** No registered byte moves.

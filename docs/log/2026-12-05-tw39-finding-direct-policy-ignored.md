---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW39
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/options.ts
  - packages/core/src/plane.ts
  - docs/log/2026-11-28-e2-14-finding-cedar-and-fault-set.md
supersedes: none
---

**What.** A policy object handed straight to `createPlane` or to the pi extension, built in code and never loaded, may set one of card TW39's options. Neither refuses it: nothing in the plane reads these options yet, so they are ignored.

**Why.** The review of 2026-12-05 checked every entry point. The refusal (`notBuiltOptions`) sits where a policy enters from a document or a request: the loader, `Plane.simulate`, `exportCedar` and `policyDiff`. It is not in the plane's constructor. This is the same position card E2.14 left its options in.

**Result.** It is not a gap that matters today. Every surface opens its policy through the loader (`openWorkspace`, the presets, the profiles). A caller in code that sets an option the plane ignores gets today's behaviour.

**Consequence.** Each building card reads its own option wherever the plane runs it. If a later card wants construction to refuse it, `createPlane` can call `notBuiltOptions`.

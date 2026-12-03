---
date: 2026-12-03
author: claude-agent
type: finding
card: E9.3
chapter: discussion
pillar: govern
hypothesis: none
evidence:
  - packages/pi-package/profiles/knowledge.yaml
  - packages/core/src/policy/evaluate.ts
  - test/e2e/knowledge.e2e.test.ts
supersedes: none
---

**What.** Under the Knowledge profile, a supersede's close lands as a candidate: every team or org write is held for review, a close included.

**Why.** The profile requires review in team and org (card E9.1), and the gate turns an active write there into a candidate.

**Result.** In the fixture, the earlier item leaves reads at once and returns, closed, only if a reviewer approves it in the approval queue; the conflict and its finding close on the allowed write.

**Consequence.** Intended by the profile; a surface may say so beside the outcome. No code change.

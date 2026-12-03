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

**Result.** In the fixture, the earlier item leaves every member's reads at once, before any review; an approval keeps it closed, and a refusal answers `engram/approval/off`, since the profile has no approval block. The conflict and its finding close on the allowed write.

**Consequence.** Kept, as decided in the fix pass (`docs/log/2026-12-03-e9-3-decision-held-close-kept.md`); the confirmation says so and a backlog row records the gaps.

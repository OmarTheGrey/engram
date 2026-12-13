---
date: 2026-12-13
author: claude-orchestrator
type: change
card: PC12
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/interim.ts
  - packages/runner/scripts/interim.ts
  - packages/runner/scripts/run.ts
  - packages/runner/test/pc12-review.test.ts
  - docs/research/preregistration.md
  - docs/roadmap.md
supersedes: none
---
**What.** The review's seven findings closed: (1) the pre-registration and README put `prereg-v1` before the first paid call, an interim run after `prereg-interim`; (2) H4's draw worded as H1's order restricted to H4's checkpoint kinds; (3) every config that is not interim refuses a free model in any role, at run and count time; (4) every request sent is counted before it is sent, shared, paced to 15 a minute; (5) interim judges get reasoning off, at least 1,024 output tokens, and the go or no-go check fails for good below nine of ten parsed verdicts; (6) the command's exits, the go after the checks, MODEL forwarded; (7) the roadmap's commit token and gate D's audit wording.

**Why.** An independent review.

**Result.** 18 new tests; 72 pass in all. Registered bytes: unchanged; the interim configs differ now also in their judge's output limit.

**Consequence.** None for paid runs.

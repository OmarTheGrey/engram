---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV59t
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - scripts/test/git-path.ts
  - packages/adapters/test/conformance/registry.ts
  - packages/adapters/test/letta/second-receipt.test.ts
supersedes: none
---

**What.** The suites over Letta's repositories start fewer git processes.

**Why.** A write is three git commands, one of them a commit, and seventeen writes one after another took 9 to 18 seconds of a 30 second limit, and all of it where one git start took 0.6.

**Result.** The run's path names git itself before the small program that starts it, 1,503 processes where there were 2,142 for the same ten tests. No commit starts git's automatic maintenance, about a third of its time. The corpus a dozen conformance cases begin with is written once in turn and once all at once, each in a hook of the default 60 seconds, and its repository copied; the two cases about the writing adapter ask that adapter.

**Consequence.** Turning off git's disk flush gave no clear gain. The commits themselves are what stops these suites going lower.

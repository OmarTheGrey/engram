---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/policy/retention.ts
  - packages/core/src/plane/retention.ts
  - packages/server/test/noninterference-kit.ts
supersedes: none
---

**What.** The fourth review found a blocking channel no pair reached. In a scope the writer may read, a budget eviction's reason named the scope's count, how many reads returned the victim (every reader's), its last change's seq and its id. Under the option `retain` and `events` kept that reason, so "no answer carries an event's seq" was false. In the reviewer's probe a co-member's read moved the victim.

**Why.** The kit's only budget case was recency in a role scope the asker cannot read, where core already words the reason redacted.

**Result.** Under the option every retention reason is redacted (`PlaneDeps.redactRetention`). Three eviction cases (utility with a co-member's read, utility with a withhold, recency) fail on anything undeclared. A plant dropping the flag is caught.

**Consequence.** A budget in a readable scope is now in the kit.

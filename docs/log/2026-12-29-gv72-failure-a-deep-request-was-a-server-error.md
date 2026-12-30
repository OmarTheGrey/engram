---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV72
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/app.ts
  - packages/server/test/hostile-text.test.ts
supersedes: none
---

**What.** A request whose body was nested some 1,500 levels deep was answered 500.

**Why.** The contract's own check of the body recursed and ran out of stack before the plane was asked.

**Result.** The routes test found it at its first run. A body nested past 1,000 levels is now refused as malformed, with 400; content between 65 and that is the plane's to refuse, with its event.

**Consequence.** An older item nested past 1,000 levels is still read, and can no longer be rewritten over HTTP.

---
date: 2026-12-21
author: claude-orchestrator
type: change
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/retention.ts
  - packages/core/src/visible.ts
  - packages/server/src/disclosure.ts
  - packages/server/test/noninterference-kit.ts
supersedes: none
---

**What.** All of the fifth check's findings are closed:
- A withheld item is named by no eviction surface.
- protect_trusted's refusal is worded without counts, and its decision is declared.
- /retain and /events are compared and declared.
- A withhold is judged at the log's access time.

Nothing is left open.

**Why.** The fourth pass fixed the reason text only.

**Result.** Pilot-run code edited: `packages/core/src/plane/retention.ts`, `visible.ts`. Registered bytes: the option is absent from the presets, and the withhold rules need a withhold in force. The sweep's withhold lookup reads the log head once more, which can move a statement count test on logs with items owned by others; output is unchanged, and GV3's `count.test.ts` stays green. Seven plants, all caught.

**Consequence.** A sixth review.

---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/out.ts
  - packages/gateway/src/stream.ts
  - packages/gateway/test/out.test.ts
supersedes: docs/log/2026-12-26-gv36-failure-upstream-trusted.md
---

**What.** Everything the gateway sends is written by one module, from values.

**Why.** The recheck found two more places where an upstream's text reached the caller unredacted or with a line end of its own: a key shaped like an item's id listed as a citation, and a comment holding a forged field. A third fault put held text out of order.

**Result.** The filters now give values, never text; `out.ts` redacts each and escapes every line end, and a test reads the sources for any other writer. The redactor holds back from the key's first character, so a text put together again equals the whole text redacted, over 3,000 ways of cutting.

**Consequence.** An upstream's comments come as the gateway's own, and every event is written again as JSON. The README's list of what redaction misses is shorter by one.

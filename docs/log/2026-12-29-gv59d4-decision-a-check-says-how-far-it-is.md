---
date: 2026-12-29
author: claude-orchestrator
type: decision
card: GV59
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/verify.ts
  - packages/server/src/stepped-audit.ts
  - packages/ui/src/Log.tsx
supersedes: none
---

**What.** The log page shows its events first, then how far the chain's check is. `within_ms` on `POST /audit/export` answers progress until every entry is verified.

**Why.** Five seconds of checking cannot be made half a second without leaving something out.

**Result.** Each request reads pages of the chain for about 100 ms. The pages are not one consistent read. An erasure or a checkpoint made meanwhile can look like a break, so a break is never told from a stepped check: the log is then verified whole. An entry changed after its page was read is not seen, which the page says, with the event it checked up to. Signed statements, receipts, checkpoints and cuts never take this path. Under `--noninterference` the option is ignored, since the number of steps is the log's size.

**Consequence.** Nothing runs by itself: an abandoned check is dropped after 30 seconds.

---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/upstream.ts
  - packages/gateway/src/stream.ts
  - packages/gateway/src/redact.ts
  - packages/gateway/test/review.test.ts
supersedes: none
---

**What.** The upstream was trusted in four places: its Retry-After was copied unread, a reply that repeated its key passed, a lone CR hid a forged `engram` field, and in `strict` its id and model name were shown.

**Why.** The first tests asked what a failing upstream says, not what a hostile or careless one can.

**Result.** Each is closed and tested, the key also when a stream splits it at any place.

**Consequence.** What redaction misses is stated: a key encoded or spread over fields, its first three characters at a split, and one shorter than eight.

---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/app.ts
  - packages/gateway/src/strict.ts
  - packages/cli/src/gateway.ts
  - packages/gateway/test/gateway.test.ts
  - packages/gateway/test/strict.test.ts
  - packages/cli/test/gateway.test.ts
  - scripts/test/pi-import-rule.test.ts
supersedes: none
---

**What.** `packages/gateway` and `engram gateway`: `POST /v1/chat/completions`, each question guarded as its credential's actor, the released context in the memory tag, the request otherwise the caller's bytes, the reply streamed through `annotate` or `strict`; the audience, purpose and mode headers; doctor's check of the upstream; `engram_gateway_probe`; the terminal interface's screen; a skill example.

**Why.** Card GV36; ADR 0073 decision 17.

**Result.** The acceptance tests were committed failing, then pass against a scripted upstream. Pilot-run code edited: none (`packages/core/bench/guard-surfaces.ts` gained `export` words only). Registered bytes: no registered run imports the package, and no policy option or schema changed.

**Consequence.** Cards GV16 and GV17 build on `strict`. Cards GV21 and GV22 reach the gateway when they are under it.

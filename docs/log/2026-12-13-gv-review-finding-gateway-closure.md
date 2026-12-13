---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: GOVERN-PLAN
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/model/package.json
  - packages/model/src/proxy.ts
  - docs/tasks/GV36.md
supersedes: none
---

**What.** The gateway can reuse the cassette proxy's request shape, not its code, and reaches a local model over HTTP.

**Why.** ADR 0073 decision 17 asked for a gateway with pi outside its dependency closure, built on the shape of `packages/model/src/proxy.ts`.

**Result.** `packages/model` depends on `@earendil-works/pi-ai` and `node-llama-cpp` (`packages/model/package.json`), so a gateway importing it would carry pi in its closure. The proxy also refuses streaming (`streamingRefused` in `proxy.ts`), which the gateway needs. Card GV36 therefore parses the same request shape itself, writes its own streaming, and treats any local model as an HTTP upstream; card GV14's runner starts that upstream.

**Consequence.** `scripts/test/pi-import-rule.test.ts` gains the gateway's package.

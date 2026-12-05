---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW21
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/ingest/src/sources.ts
  - packages/core/src/ingest.ts
  - packages/cli/src/ingest.ts
  - packages/cli/src/tools/ingest.ts
  - packages/server/src/erase.ts
  - "make test-one T=packages/ingest/test/sessions.test.ts"
supersedes: none
---

**What.** Card TW21 adds `@engram/ingest`: five readers (Claude Code, Codex, pi, the ChatGPT and Claude exports), each refusing an unknown version by name, a small ZIP reader, the per-person source cache; core's `authorship`, `checkSpan`, `dedupKey` and `ingestRef`; `engram ingest scan` and `stage`; the MCP tools `engram_ingest_scan` and `memory_ingest`; the cache erased by `engram erase` and POST /erase.

**Why.** Only the person's own words can ever be shared (ADR 0063, decision 4).

**Result.** On the synthetic fixtures, 13 own prompts staged, 1 held by the secrets guard, 24 strings of other text never staged, three unknown sources refused; 50 of Distill's pi sessions read. Pilot-run code edited: `packages/core/src/index.ts`, `packages/core/src/ingest.ts` (new), `packages/server/src/{workspace,erase,routes,contract,index}.ts`. Registered bytes: `make test-invariants`, the core and server projects and `make api-check` pass; only `h1-leakage` moved.

**Consequence.** Cards TW22 to TW25 build on it.

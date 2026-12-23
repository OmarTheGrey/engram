---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV52.md
  - packages/core/src/plane/guard.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/events.ts
  - packages/cli/src/format.ts
  - packages/mcp/src/agent/tools.ts
  - packages/server/src/contract.ts
supersedes: docs/log/2026-12-23-gv52-change-plane-and-surface-follow-ups.md
---

**What.** Round 4's follow-ups in the plane and its surfaces, as rebased onto GV50 (#357), each with a test first: a guard's candidates, one id in two spellings counted once and each proposal answered by one item at most; a fetch cut stated only when an active match was left out; every reach listener of a handle runs; settle's untrusted branch tested beside GV50's own test; the CLI prints a `term#<n>` component with its word; contract, help, `memory_guard`'s parameters and the documents say what the code does; ten status lines corrected. The receipt and audit points are GV50's (gv52-decision-rebase-onto-gv50).

**Why.** The final reviews of GV4, GV5, GV9, GV40 and GV49 (docs/tasks/GV52.md, its triage).

**Result.** Pilot-run code edited: packages/core/src/plane/read.ts, guard.ts and events.ts. Registered bytes: see the card's finding on registered bytes.

**Consequence.** Eighteen points are left, each named with its card; GV18's are a change entry of their own.

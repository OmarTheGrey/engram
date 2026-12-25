---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/clearance.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/items.ts
  - packages/core/src/plane/text-index.ts
  - packages/core/test/unit/policy/clearance.test.ts
  - packages/core/test/property/clearance.test.ts
  - packages/core/test/property/timing-parity.test.ts
supersedes: none
---

**What.** Clearance in policy: `policy/clearance.ts` (effective level and category, clearance per group, purpose and category, a purpose's reach a ceiling); the loader lifts `sensitivity.categories`, `defaults`, `clearance`, `purposes.list` and `purposes.reach` (with an optional category). An item above the reader's clearance is out of its reach in every read, by-id read, narrowed read, guard, who-can-read, explain-absent and `withholdLookup` caller. `purpose` on `POST /read`, `/read/{id}`, `/guard`, `engram read`, `engram guard` and four MCP tools. The twelfth invariant; a timing-parity arm; migration 21.

**Why.** Card GV10; the plan's first goal (F3).

**Result.** Tests failed first, then pass. Pilot-run code edited: `policy/evaluate.ts` untouched; `options.ts`, `load.ts`, `cedar.ts`, `diff.ts`, `plane/read.ts`, `read-reason.ts`, `items.ts`, `server/src/contract.ts`, `routes.ts`. Registered bytes: see gv10-finding-registered-bytes. Presets set neither block.

**Consequence.** Card GV11 puts overrides first.

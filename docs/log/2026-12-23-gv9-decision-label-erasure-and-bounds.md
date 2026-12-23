---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV9
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/chain.ts
  - packages/core/src/log/redact.ts
  - packages/core/src/schema.ts
  - packages/server/src/openapi.ts
  - docs/decisions/0002-schema-and-generated-contracts.md
supersedes: none
---

**What.** Under the review: a label is erased with its item, committed as chain parts only where held, so unlabelled skeletons and the chain version stay; `Category` bounded at 64, `Purpose` not (no index holds it); the cross-field rules also go into the OpenAPI document, as `if`/`then`/`else`, since `anyOf` widened the client's types to `unknown`; `EventView` keeps the event rule; both label columns collate bytewise on Postgres. No change for the disclosure pin of `schema_version` 1 or 2: a version 2 item without a label is valid. An empty `sensitivity: {}` loads, as other empty blocks do.

**Why.** GDPR Article 9; one outcome per backend; served schemas as strict as zod. The lead's words of 2026-12-23: "strive for making the whole product holistically perfect".

**Result.** ADR 0002's amendment states each.

**Consequence.** Python types for the policy's defaults and clearance are one shape each.

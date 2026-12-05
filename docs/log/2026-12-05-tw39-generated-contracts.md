---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW39
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - sdk/schema/Policy.json
  - sdk/openapi.json
  - sdk/ts/src/schema.ts
  - packages/ui/src/api/schema.ts
  - research/engram_types/Policy.py
  - make api-check
supersedes: none
---

**What.** `make api` regenerated the Policy JSON Schema, the OpenAPI document, the TypeScript clients in `sdk/ts` and `packages/ui/src/api`, and the Python `Policy` type with card TW39's four options.

**Why.** Every reader of the policy ships in this repository and must accept what core accepts (ADR 0002, decision D2's cost).

**Result.** Five generated files changed, additions only (255 lines, no deletion). The Python `Purposes` type has a field named `list`, a builtin and not a keyword: mypy passes and `get_type_hints` resolves it, so the name stays. No surface lists policy fields, so no frame golden moved.

**Consequence.** Nothing for the surfaces until a consuming card builds its option.

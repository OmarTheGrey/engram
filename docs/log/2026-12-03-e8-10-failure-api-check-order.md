---
date: 2026-12-03
author: claude-agent
type: failure
card: E8.10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - sdk/openapi.json
  - packages/ui/src/api/schema.ts
supersedes: none
---

**What.** `make api-check` failed once on this card's branch.

**Why.** It ran before the regenerated client and OpenAPI document were committed; the check compares what `make api` writes with what is committed.

**Result.** After the commit, `make api` changed nothing and `make api-check` passed.

**Consequence.** Run `make api-check` after committing the generated files.

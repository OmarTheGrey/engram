---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW19
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/contract.ts
  - packages/ui/src/data.ts
supersedes: none
---

**What.** The inspector's typecheck failed on the label response: the generated client typed a citation as `{item_id}` while the contract's own type had `trust: null`.

**Why.** A `z.null()` field did not reach the OpenAPI document as a required property.

**Result.** The draft citation's trust is a nullable string; `make api` regenerated the client and both typechecks pass.

**Consequence.** None.

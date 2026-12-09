---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW34
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/view/src/disclosures.ts
  - packages/core/src/plane/attestations.ts
  - packages/core/test/unit/plane/disclosures.test.ts
  - packages/view/test/disclosures.test.ts
supersedes: none
---

**What.** After `origin/post-dogfood` was merged in (no textual conflict), `tsc` failed at `packages/view/src/disclosures.ts(26,34)`: card TW14's `disclosureBadge` builds an `EventAttestation` from a `Verification`, which had no `act`, and TW34 made `act` a required field.

**Why.** The two cards were built at once on different bases; each typechecked alone.

**Result.** Rather than pass `act: null`, `Verification` (core's `verificationOf`) carries `act`, gated by the same `acts` flag, and the record's headline names the acting agent for its reader ("agent:claude-code/sam, for person:sam, read 1 of your items"). Tested in core and view; `make api` regenerated the contract.

**Consequence.** A field added to `EventAttestation` is checked against `Verification` too.

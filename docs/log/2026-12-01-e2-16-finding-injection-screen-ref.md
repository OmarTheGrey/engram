---
date: 2026-12-01
author: claude-agent
type: finding
card: E2.16
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/injection-screen.ts
  - packages/core/src/policy/secrets.ts
supersedes: none
---

**What.** The secret and personal-data guards now read `provenance.ref`; the injection screen (card E2.10) still reads content only, and no guard reads the item's other fields (owner, `provenance.actor`, grants, `store_ref`).

**Why.** The card names the secret guard's gap and `secrets.ts`, not `injection-screen.ts`; a ref is a locator a model reads less often than content, and an injected instruction there is a weaker route than a credential.

**Result.** `research/configs/secret-guard.json` lists the other fields as a limit; the injection screen's own limits are unchanged.

**Consequence.** If proposal P1 or P2 registers a guard arm, whether the injection screen should read the ref is a question for that arm's card.

---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW7
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/pi-package/profiles/twin.yaml
  - docs/decisions/0005-bi-temporal-validity.md
  - docs/decisions/0040-trust-floors.md
supersedes: none
---

**What.** Under `twin.yaml` an agent's plain `Plane.write` on the person's own item id (a model or delegate key on `POST /items`) can close her fact or rewrite its value as model content: the profile's person write rule allows model writes, and only the trust options (ADR 0040) would refuse a less trusted rewrite.

**Why.** The keyed write's guarantee covers the keyed write only; ADR 0005's first TW7 amendment said "nothing else is closed without a person's act", which is not so.

**Result.** The amendment now says what holds. The twin profile does not set the trust options while the members' dogfood runs.

**Consequence.** For card TW30 (the profile after the dogfood): turn the trust floors on. For card TW5 (the delegation invariant): a delegated or model write that rewrites the person's own item is the case to hold.

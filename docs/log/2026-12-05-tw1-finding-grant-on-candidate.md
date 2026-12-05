---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW1
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/grants.ts
  - docs/decisions/0034-grant-change-is-the-owners-governed-write.md
supersedes: none
---

**What.** The probe of card TW1 granted an imported row to bob while it was still a candidate, before any acceptance, and the grant change was allowed (`engram/grant/change`).

**Why.** The probe tried whether the owner's acceptance was needed for the grant at all.

**Result.** Bob could not read the item while it stayed a candidate, since a read returns active items only, so nothing leaked. Once the owner accepts it, the grant made earlier takes effect with no grant decision at acceptance time. ADR 0049's live-grant rule covers held items only, not an ordinary import candidate. Since card TW1 an agent's import is `model` and such a grant is refused anyway; a person's own import is the case left.

**Consequence.** Not changed here. A later card decides whether a grant on a candidate is refused or judged again at acceptance.

---
date: 2026-12-01
author: claude-agent
type: change
card: E9.13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/crypto/sealed.ts
  - packages/core/test/unit/crypto/seal-review.test.ts
supersedes: none
---

**What.** Review finding E9.13-2 fixed: `useSealing` refuses, with a reason, a later plane on a handle that seals when it would turn sealing off or bring another key provider.

**Why.** The last plane on a handle won, so a redacting plane silently made a shred plane write plaintext.

**Result.** Tested: the redacting plane is refused, later writes stay sealed, and the same provider and mode again (createPlane then offboard) is accepted.

**Consequence.** A surface wanting two modes opens two handles.

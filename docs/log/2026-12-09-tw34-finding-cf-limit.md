---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW34
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/auth.ts
  - packages/server/test/auth.test.ts
supersedes: none
---

**What.** `identifier` now refuses control (`\p{Cc}`), format (`\p{Cf}`: bidi overrides and isolates, zero-width characters, the soft hyphen, the byte order mark), line and paragraph separator characters in an `act` claim's `iss` and `sub`.

**Why.** A bidi override or a zero-width character lets a recorded name read as another on screen.

**Result.** Tested on eight such characters at each position a name can take; letters of any script and ordinary spaces still pass. The limit: a homoglyph (Cyrillic "а" for Latin "a") or a lookalike in another script is still a name, and is drawn as given. Engram records the issuer's claim and never checks the agent, so the issuer is trusted for which names it puts there.

**Consequence.** A confusable check (Unicode TR39 skeletons) would be a card of its own.

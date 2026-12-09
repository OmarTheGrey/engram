---
date: 2026-12-06
author: claude-agent
type: decision
card: TW34
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0042-verified-actors.md
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
supersedes: none
---

**What.** The `act` claim is stored as its identity claims only (`iss`, `sub`, a nested `act`), canonical JSON at most 8 actors deep and 1,024 bytes; the chain digests it as a key only when not null; a verified viewer shown an attested row sees it.

**Why.** RFC 8693 gives other claims inside `act` no meaning, and the row is chained, so it cannot shed them at offboarding. Canonical form gives one claim one digest; the bounds keep an issuer from filling the side table. A key only when present keeps every existing digest. The review of card TW34 (S1) showed `act` may hold a client id, so it follows TW4's rule for the issuer and subject on who may see it.

**Result.** ADR 0042, ADR 0038 and ADR 0066 each gain an amendment of 2026-12-06.

**Consequence.** `may_act` and token exchange stay out of scope.

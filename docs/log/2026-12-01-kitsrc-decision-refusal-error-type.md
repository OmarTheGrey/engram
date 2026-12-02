---
date: 2026-12-01
author: claude-agent
type: decision
card: KITSRC
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/kit/src/index.ts
  - packages/kit/README.md
supersedes: none
---

**What.** The refusal is a new class, `EngramCredentialRefused`, with `refusal` (`source`, `actor` or `unverified`), the credential's `source` and `holder`, and the kit's `actor`; it extends neither `EngramRejected` nor `EngramCallError`.

**Why.** The card asked for a typed rejection carrying no event, since no call was made. `EngramRejected` always carries a plane's deny event and `EngramCallError` a status the server gave for a call; a refusal the kit makes itself is neither, and an adapter that treats a plane's deny as a tool error must not mistake this for one.

**Result.** The message names the source and both actors, as `modelSourced` does, and how to make a model-sourced key.

**Consequence.** An adapter that catches only `EngramRejected` lets the refusal through, which fails closed.

---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/server/src/app.ts
  - packages/server/src/contract.ts
  - sdk/openapi.json
supersedes: none
---

**What.** How `responses.noninterference` changes answers: app.ts applies the declared list after the route runs (removed, redacted, nulled), and refuses a request naming a log position (`after`, `seqs`, a diff point given as a seq) with 400 before it runs. `EventView`, a MemoryEvent without its seq, is an added OpenAPI component; every route's schema keeps MemoryEvent.

**Why.** One place, driven by the list the test reads, so the list and the option cannot drift. A seq-addressed request is answered from where others' events fall, and no field removal can fix that. Keeping the route schemas keeps the contract and every generated client byte for byte without the option, the card's guard.

**Result.** `make api` adds only `EventView` (199 added lines, none removed). The MCP events tool joins attestations by event id, so it works under the option too.

**Consequence.** A client of a server under the option reads no seq; the inspector's seq column is then empty.

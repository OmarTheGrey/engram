---
date: 2026-12-01
author: claude-agent
type: decision
card: E8.8
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/ui/src/credential.ts
  - packages/server/src/routes.ts
supersedes: none
---

**What.** The inspector is given its key in its address fragment (`#key=`) or a key field shown on a 401, held in memory only; `engram serve` gains no flag that prints the key.

**Why.** The card says a key given at serve time and never stored in the page. A serve flag would print a secret into serve's output, which the TUI's serve screen shows and copies; the fragment is never sent to the server or logged, and the page drops it from the address at once.

**Result.** The operator opens the served address with the key `engram key create` printed; `GET /viewer` answers that key's actor.

**Consequence.** If the lead wants a serve flag, it can print the address with a placeholder.

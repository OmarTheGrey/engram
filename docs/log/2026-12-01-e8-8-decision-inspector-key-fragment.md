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

**Why.** A serve flag would print a secret into serve's output, which the TUI's serve screen shows and copies; a fragment is never sent to the server.

**Result.** The operator types the key `engram key create` printed, or opens the address with it as the whole fragment, which the page strips before anything runs, and on a hash change too; `GET /viewer` answers that key's actor. A key given in the address stays in the browser's own history (review finding E8.8-5), so the key field is preferred, and such a key should expire soon.

**Consequence.** A serve flag could print the address with a placeholder.

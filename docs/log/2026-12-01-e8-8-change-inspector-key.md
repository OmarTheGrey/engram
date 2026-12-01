---
date: 2026-12-01
author: claude-agent
type: change
card: E8.8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/ui/src/credential.ts
  - packages/ui/src/main.tsx
  - packages/server/src/routes.ts
  - packages/server/test/auth.test.ts
supersedes: none
---

**What.** The inspector sends a credential: a key given in its address as `#key=<key>`, which the address loses at once, or typed into a key field the page shows on a 401, held in memory only; `GET /viewer` answers the credential's actor, so the page views as its key's actor.

**Why.** Card E8.12's finding: the inspector sent none, so it worked under `--insecure-loopback` only.

**Result.** Two server tests, red first: `/viewer` answers the key's actor for dana's and the agent's keys and 401 without one; the queue route binds to the key's actor and refuses another's with 403. In Chromium on a server with an API key: the page asks for the key, then views as person:ada; given in the address it lands on the queue with no `key=` left, empty localStorage, sessionStorage and cookies, and the key not in the page.

**Consequence.** It works with credentials.

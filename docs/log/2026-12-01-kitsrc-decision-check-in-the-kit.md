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
  - packages/cli/src/mcp.ts
supersedes: none
---

**What.** The kit reads `GET /viewer` with its own copy of `modelSourced`'s rule (`checkCredential`), through the generated client, rather than sharing code with `packages/cli/src/mcp.ts`.

**Why.** The kit's closure may not hold the CLI or the server, and core makes no HTTP calls, so no shared home exists without a new package. The rule is the server's answer read as a precondition on the caller's own credential, not a policy decision about memory (rule 1): the plane still decides every call the kit makes.

**Result.** Same order and fail-closed reading as `modelSourced`: only `credential: false` passes unchecked, then source, then actor.

**Consequence.** Two copies of a ten-line rule can drift; a change to `/viewer`'s answer must update both, and the tests of each pin it.

---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW38
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/acts.ts
  - packages/server/src/routes.ts
  - packages/server/src/auth.ts
  - packages/cli/src/tools/local.ts
  - packages/cli/test/agent-key-source.test.ts
  - "make test-one T=packages/cli/test/agent-key-source.test.ts"
supersedes: none
---

**What.** For card TW38, core's `actingSource` records a delegate key's content act as `model`; every route declares `acts` (content, authority or none), `bindActor` reads it, and the agent profile's tools take theirs from it (`ROUTE_ACTS`). `engram_key_create` refuses source `import`.

**Why.** A key an agent makes must not record its text as the person's.

**Result.** Before (the probe, twin profile, real HTTP): the import key's write was `import`, accepted (`engram/promote/owner-person`), granted (`engram/grant/change`), read by bob (`profile.twin/read/grants`); the delegate key's write was `user`, active, granted, read by bob. After: the delegate key's write is `model`, attested `delegated`; the grant is denied under `engram/write/grant` and bob reads nothing; the tool refuses the import key. A person's plain, import and delegate keys act as before for their acts. No registered byte moved; `make api-check` is clean.

**Consequence.** None for the presets.

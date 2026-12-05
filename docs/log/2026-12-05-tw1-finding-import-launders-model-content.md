---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW1
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/twin-import-source.test.ts
  - docs/tasks/TW1.md
  - "make test-one T=packages/cli/test/twin-import-source.test.ts"
supersedes: none
---

**What.** An agent on the MCP agent profile, under delegated authority and the twin profile, shared its own text with another person past ADR 0021's decision D4 ("model content carries no grants").

**Why.** A probe of the twin dogfood's paths asked whether import, the owner's acceptance and a grant compose into a laundering channel.

**Result.** Five decisions, every one allowed, in process and over `--server`: the text written to a file; `memory_import` wrote it as `import:person:dana`, kind `import`, a candidate (`profile.twin/write/person`); the owner's acceptance (`engram/promote/owner-person`, attested delegated); a grant to bob (`engram/grant/change`); bob's reads (`profile.twin/read/grants`). The same text by `memory_write` is `model` and its grant is denied (`engram/write/grant`). Cause: `importedWrite` read the row's claim, never the importing session's source.

**Consequence.** Card TW1 fixes it. Also seen, for a later card: under delegation `engram_key_create` mints a key of source `import` or `user`, which the server trusts.

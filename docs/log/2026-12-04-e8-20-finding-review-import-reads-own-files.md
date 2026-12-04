---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.20
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/secret-places.ts
  - packages/cli/src/tools/context.ts
  - packages/cli/test/tools.test.ts
  - packages/cli/test/mcp-cli-tools.test.ts
supersedes: none
---

**What.** Review finding E8.20-1 (critical): `memory_import` read any admitted file, so an agent could import a store's files, the log, an API key's file or a signing key as a candidate, accept it in its own person scope and read it back, past the read filter and out of the key files (the review's probes p2 and p3).

**Why.** The path rule admitted folders, not kinds of file: the store, the log and the secrets lay inside admitted folders.

**Result.** Every file argument is now checked for its use against one list of protected places (`secret-places.ts`): stores, the log and its companions, secrets, keys, the output folders, the key file, harness config. Only a key argument may name a key, never echoed. Tests refuse each of p2's and p3's targets; a mutant without the check fails.

**Consequence.** The hook guards the same list.

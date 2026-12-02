---
date: 2026-12-01
author: claude-agent
type: change
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
  - packages/cli/src/registry.ts
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** `engram erase --person <person:id> [--handover role=who] [--receipt <file> --key <pem>]` and `engram verify-receipt` are added to the CLI and registered (home: false).

**Why.** The card's goal names the two commands; offboarding had no surface.

**Result.** Erase opens the workspace, checks the chain under the signing key before anything is erased, reads the wrapped keys' digests, offboards as a user-sourced actor and signs the receipt; a deny erases nothing (exit 1, no file). Verify-receipt reads a SQLite log's file and WAL before opening it read only, opens the store read only and prints each check with its words. `packages/cli/test/erase.test.ts`: 8 tests over a real files store, valid exit 0, unchecked exit 3 without a key or a store, invalid exit 1 for an edited receipt or another key, adopted memories left in the folder unchecked, rule 12.

**Consequence.** AGENTS.md and CLAUDE.md list both commands.

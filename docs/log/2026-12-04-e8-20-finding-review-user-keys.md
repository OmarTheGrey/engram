---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.20
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** Review finding E8.20-4: `engram_key_create` with `source: user` made a key without the delegation mark, whose acts a server would attest as the person's own; and `secret_out` could put a key's file anywhere admitted, the project among them (probe p7).

**Why.** ADR 0060 requires that a delegated act be told apart; a key in the project is readable by every tool.

**Result.** A user-sourced key is always created with `--delegate`; an import actor's key with source user is refused; a secret's file (an API key, a signing key, an operator key) may lie only in `secrets/` or `<home>/.engram-keys`. Tests and two mutants.

**Consequence.** An agent cannot mint a key that passes for the person's own.

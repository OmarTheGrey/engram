---
date: 2026-12-01
author: claude-agent
type: change
card: E8.8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
  - packages/cli/src/registry.ts
  - packages/cli/test/review.test.ts
  - packages/cli/test/parity.test.ts
supersedes: none
---

**What.** `engram review list | approve <id> --to <scope> | reject <id> --note <text>`, one plane command over the three routes as a user-sourced actor, with `--reviewed-version`; three registry entries with `home: false`, the help section, and E8.16's parity operations and probes for each.

**Why.** The card's step 3: the CLI commands through the generated client.

**Result.** `packages/cli/test/review.test.ts`, 4 tests: list prints each request with its route, expiry and the command that decides it, appends nothing, shows an outsider none; approve denies the unrouted reviewer and the stale pin and allows the lead; reject retires with the note as reason, exit 0; bad usage exits 2. Removing the pin from the request failed the approve test. The parity suite grew to 33 tests, all agreeing across the HTTP API, the CLI, the CLI against a server and the TUI.

**Consequence.** The command list in AGENTS.md and CLAUDE.md names it.

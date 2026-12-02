---
date: 2026-12-02
author: claude-agent
type: decision
card: TUI-W
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
  - packages/cli/src/tui/screens/home.ts
  - docs/design/tui.md
supersedes: none
---

**What.** Home's final set is 25 commands: the approval queue joins (`Q`); key create and key revoke leave for the keys screen, so Keys is one row (`a`); log checkpoint leaves for the log verify screen.

**Why.** By frequency. A member reads, writes, checks, explains, asks who can read, lists scopes, looks at events and exports daily; an owner promotes, supersedes, changes grants, works the approval queue, sweeps and lints; an operator opens policy, simulate, verify the log, import, serve, MCP, the hook, keys, doctor and harness memory. Creating and revoking a key, and checkpointing the log, are rare operator steps that follow listing keys and verifying the log. The design's mockup already had one Keys row at `a`.

**Result.** 31 of 33 list lines at 120x40, two spare. `A`, `R` and `F` are free.

**Consequence.** A later Home row must displace one by the same test.

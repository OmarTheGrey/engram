---
date: 2026-12-01
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
supersedes: none
---

**What.** The commands are `engram operator-key create` and `engram operator-key rotate`, not `engram key rotate-operator`.

**Why.** The registry's names are a noun and a verb (`key create`, `log verify`, `policy diff`), and `key` is the API keys a server accepts, a different key with a different file.

**Result.** One help section, one handler, both in group machine with `home: false`.

**Consequence.** Nothing.

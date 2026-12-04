---
date: 2026-12-04
author: claude-orchestrator
type: failure
card: HOOK2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - scripts/test/no-docker.test.ts
  - packages/core/test/unit/no-bypass-hook2-precision.test.ts
supersedes: none
---

**What.** After card HOOK2 merged (#239), the scripts project's no-Docker guard failed on main: HOOK2's precision table lists an agent's everyday `docker ...` commands as strings the hook must let pass, and the guard reads any container-runtime word in a test source as a call.

**Why.** Card HOOK2's gates ran the core, mcp, cli and pi-extension projects whole, not the scripts project, which holds the guard. Found while gating the README changelog.

**Result.** The guard names the one file whose commands are data in a set, `COMMAND_DATA`, with its reason, and a new test holds that such a file imports nothing that starts a process (child_process, worker_threads, cluster, execa, zx, node-pty). Without the exemption the guard fails; with it, five tests pass.

**Consequence.** A card that changes shell-check tests runs the scripts project too.

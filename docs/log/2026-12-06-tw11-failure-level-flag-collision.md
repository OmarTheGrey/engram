---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
  - packages/cli/test/parity.test.ts
supersedes: none
---

**What.** The first `engram withhold` took the level as `--level`, which every plane command already uses for the actor's reading level (the registry's actor options); the withhold options overrode it, so `engram withhold list --as person:eve --level person` was refused as a usage error.

**Why.** The CLI leak suite (card E8.16) runs every command as each probe actor with `--level`; eight of its cases failed with exit 2 naming the flag.

**Result.** The withhold's level is `--sensitivity normal|private|sensitive`, WeClone's own word, and a comment at the option says why it is not `--level`; the help, AGENTS.md's command line and the goldens follow. The MCP tool and the route keep `level`, where no actor field shares the name.

**Consequence.** A note for later cards: the actor options' names (`as`, `level`, `member`, `owner`) are taken in every plane command.

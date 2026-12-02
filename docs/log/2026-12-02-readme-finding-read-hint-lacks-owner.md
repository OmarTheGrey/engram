---
date: 2026-12-02
author: claude-agent
type: finding
card: README
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
  - README.md
supersedes: none
---

**What.** `engram read` ends with the hint `engram explain <read id> --db <log>`, and run as printed that command exits 2: `give --as <principal> or --owner <id>`.

**Why.** Found while running the README's first loop.

**Result.** With `--owner alice` added, the explain answers (exit 0). The README writes the explain step with `--owner alice`. The hint itself is not changed here.

**Consequence.** The read's hint could carry the actor flags the read was given. A small CLI change for a later card; its help reference (`packages/cli/test/help-main.txt`) is unaffected.

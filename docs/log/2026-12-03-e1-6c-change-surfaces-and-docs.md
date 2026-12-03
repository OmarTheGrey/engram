---
date: 2026-12-03
author: claude-agent
type: change
card: E1.6c
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/log.ts
  - packages/cli/src/registry.ts
  - packages/cli/src/tui/screens/data.ts
  - packages/cli/test/log.test.ts
  - packages/cli/test/help-main.txt
  - docs/design/tui-video.svg
  - AGENTS.md
  - README.md
  - research/configs/claims.json
  - docs/research/claims.md
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
supersedes: none
---

**What.** The CLI's verify note, help and exit-code lines, the TUI's status words, AGENTS.md and CLAUDE.md, both READMEs, the architecture, the claims ledger's `tamper-evident-log` limits and ADR 0038 (a dated amendment, proposed) say exactly what OK means.

**Why.** Each said, or implied, that a signed checkpoint stored in the log could make OK; AGENTS.md said the opposite of what the code did.

**Result.** A CLI test reproduces RDV-2 on a fixture log through `engram log checkpoint`, a cut with database access, and `engram log verify`: exit 3 and the cut's note without `--checkpoint`, exit 1 at `held` with it. `help-main.txt`, the help literal in `commands.test.ts`, eight log verify frame goldens (the status line only) and `docs/design/tui-video.svg` (`make tui-video`) follow. The claim's tier is unchanged.

**Consequence.** The README no longer states the old behaviour as a limit.

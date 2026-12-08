---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: TW10
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tui/screens/twin.ts
  - packages/cli/test/tui/twin.test.ts
  - docs/design/tui.md
supersedes: none
---

**What.** In the terminal interface, `x` retires with two plain commands asked about once: `engram read --item <id>`, then `engram write --file <file>`, where the screen writes the item's next version, retired, to a JSON file in a folder of its own under the OS temp folder (`engram-tui-retire-*`).

**Why.** ADR 0044 says every act runs its plain command, shown and copied. `engram write` retires only from `--file`; it has no status flag, and the card adds no CLI flag or command. A temp file keeps the person's home and the store folder untouched.

**Result.** The confirmation names both commands and the file; both are in the session's summary, and the test reruns them plain from the same state with the same exit codes.

**Consequence.** The file lasts as long as the OS keeps its temp folder; the summary's line works while it is there.

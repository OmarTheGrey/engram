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

**What.** In the terminal, `x` retires with two plain commands asked once: `engram read --item <id>`, then `engram write --file <file>`, the file holding the next version, retired, in a folder of its own under the OS temp folder (`engram-tui-retire-*`). Since the review fix pass the folder is made only after the person says yes and is removed once the write ran.

**Why.** ADR 0044: every act runs its plain command. `engram write` retires only from `--file`, and the card adds no flag. A temp file leaves the home and the store folder alone.

**Result.** The confirmation names both commands; both are in the session's summary. The file holds the item's whole content, beyond offboarding's erasure, so it never outlives the write. The test checks both.

**Consequence.** The summary's write line names a file that is gone: rerunning it needs the file again.

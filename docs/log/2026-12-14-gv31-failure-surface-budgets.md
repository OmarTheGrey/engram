---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/registry.test.ts
  - packages/cli/test/mcp-cli-tools.test.ts
  - packages/cli/src/tools/local.ts
supersedes: none
---

**What.** Two surface checks refused the first wording. `registry.test.ts` holds main's HELP byte for byte, so the lines added to the help sections of `serve` and `doctor` failed it; `mcp-cli-tools.test.ts` caps the CLI tools' descriptions at 4,500 characters, and `engram_doctor`'s longer description took the listing to 4,563.

**Why.** An existing command's flag is described by its registry entry (`help`), not by new HELP lines, as card TW48's `--rehash-models` is; the listing's description budget had 7 characters left.

**Result.** The help lines were taken out (`engram serve --help` and `engram doctor --help` still show each flag from the registry); `engram_doctor`'s description is unchanged, and its `disclosure` argument says what it returns. The TUI's serve and doctor frames count one more flag.

**Consequence.** None beyond these files.

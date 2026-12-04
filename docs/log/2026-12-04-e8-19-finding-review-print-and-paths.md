---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/mcp-install-review.test.ts
  - packages/cli/test/mcp-install.test.ts
supersedes: none
---

**What.** Three printed or carried values were unsafe: the `claude mcp add-json` line quoted the JSON for POSIX shells only (M3), a relative `--policy` file stayed relative in the entry (M4), and odd OS user names made odd principals (M5: `José` became `jos`, `..` became `person:..`).

**Why.** Found by the review's probes.

**Result.** Only the JSON is printed, with the command named in a note; a `--policy` naming an existing file is made absolute, a preset's name kept; accents are folded (`person:jose`), and a name leaving no letter or digit is refused with a message naming the name and `--as person:<name>`.

**Consequence.** None beyond the tests.

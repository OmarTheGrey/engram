---
date: 2026-12-02
author: claude-agent
type: change
card: E9.14
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/asks.ts
  - packages/cli/test/tui/asks-erase.test.ts
supersedes: none
---

**What.** Review finding E9.14-3 fixed: the TUI's confirmation before an erase says what is erased, names the handovers and the receipt, and asks for the `--person` value typed, taken by name.

**Why.** The dialog read key revoke's words, and the word to type was the line's third word.

**Result.** `asks-erase.test.ts` checks the words and the typed value with `--person` first and after `--handover`, and that key revoke keeps its own text. The button is Erase.

**Consequence.** Nothing.

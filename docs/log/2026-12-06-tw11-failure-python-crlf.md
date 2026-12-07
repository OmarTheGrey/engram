---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/contract.ts
  - packages/core/src/dogfood.ts
supersedes: none
---

**What.** Edits made with a Python script on Windows wrote four files with CRLF line endings (`contract.ts`, `dogfood.ts`, `policy/cases.ts`, `invariants.test.ts`).

**Why.** Python's text mode on Windows translates `\n` to `\r\n` on write; Biome's format pass had rewritten the other edited files with LF, which hid it until git warned.

**Result.** The four files were rewritten with LF and every later edit opened files with `newline="\n"`; no committed file carried a CR.

**Consequence.** A note for agents editing on Windows: write with an explicit newline, or let Biome format the file.

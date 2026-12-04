---
date: 2026-12-04
author: claude-agent
type: finding
card: HOOK2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass/computed.ts
  - packages/core/test/unit/no-bypass-hook2-verify.test.ts
supersedes: none
---

**What.** Verification finding M1: `eval "$(cat init)"`, `source <(cat init)` and `bash <(cat init)` passed, the word `init` read as an emitter's keyword.

**Why.** The keyword counted anywhere after the tool.

**Result.** It counts only as the tool's subcommand, and a tool that prints or transforms text is no emitter. Reverting fails 3 verification rows. `eval "$(./tool completion bash)"` passes: its tool is a program run by name (decision).

**Consequence.** Emitter keywords in other positions are refused.

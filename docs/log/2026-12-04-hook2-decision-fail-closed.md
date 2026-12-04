---
date: 2026-12-04
author: claude-agent
type: decision
card: HOOK2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/no-bypass/computed.ts
  - docs/decisions/0014-no-bypass.md
supersedes: none
---

**What.** While any store root or protected path is configured, the check refuses text it cannot judge: a decoder whose output is used, a programmatic decoder or string builder, a transformed string in a substitution, `eval` or `iex` of a computed argument, a wholly computed shell script, a shell reading a process substitution, and an encoded PowerShell command that does not decode to readable text.

**Why.** The brief asks to fail closed on what cannot be parsed, with the cost written down.

**Result.** Costs pinned: `eval "$(ssh-agent -s)"`, `source <(kubectl completion bash)`, `... | base64 -d | jq .`, one-liners using `b64decode`. A decoder alone (`echo aGVsbG8= | base64 -d`) passes.

**Consequence.** If wrong, an agent uses a literal path or a script file for those tasks; the runner configures no roots, so no registered condition is touched.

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

**What.** A bare listing (one `du`, `tree`, `ls`, `dir`, `Get-ChildItem` or `find` without an action, with no pipe, list, redirection or substitution) is not refused for walking a folder that holds a protected path.

**Why.** It shows names and sizes, no content; refusing `du -sh ~` and `ls -R ~` costs more than the names of key files are worth. A listing fed to anything (`| xargs cat`, `-exec`, `> file`) is no longer bare and is refused.

**Result.** `du -sh ~`, `ls -R ~`, `tree ~`, `find ~ -name '*.pem'` and `Get-ChildItem -Recurse ~` pass; `find ~ -name '*.pem' | xargs cat` and `ls -R ~ > list.txt` are refused. Store roots keep refusing every walk, listings included.

**Consequence.** If wrong, an agent learns the names of key files, never their content.

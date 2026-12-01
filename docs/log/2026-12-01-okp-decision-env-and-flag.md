---
date: 2026-12-01
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
  - packages/cli/test/help-main.txt
supersedes: none
---

**What.** Every surface finds the key by `ENGRAM_OPERATOR_KEY`; only the rotate command takes a flag, `--operator-key`.

**Why.** The pi package and the hook take no workspace flags, the variable reaches every surface the opener opens, and main's help for the shared store flags is frozen by the registry test (`help-main.txt`), so a shared flag would rewrite it.

**Result.** `WorkspaceOptions.operatorKey` lets a programmatic caller name it; the registry lists the variable on every command that opens a workspace.

**Consequence.** A shared flag can be added with the help reference refreshed.

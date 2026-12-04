---
date: 2026-12-04
author: claude-orchestrator
type: failure
card: E8.19
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/mcp-install-served.test.ts
  - docs/decisions/0061-installing-engram-into-any-harness.md
supersedes: none
---

**What.** `engram mcp install claude-code --hook --server <url> --root <folder>`, the dogfood's install, wrote a server entry that never started: it launched `engram mcp` with `--root`, `--owner` and `--server` together, and `engram mcp` refuses a workspace flag beside a server.

**Why.** Card E8.19 carried every workspace flag into the entry and its tests installed in process only. Found rehearsing the dogfood run book on a scratch home.

**Result.** Over `--server`, or `ENGRAM_SERVER_URL` (now written into the entry), the entry carries no workspace flag; with `--hook`, `--root` goes to the hook alone; any other workspace flag, or `--root` without `--hook`, is refused before anything is written. The report's note now says a loopback server needs no token. Ten tests, nine failing before the fix; ADR 0061 amended.

**Consequence.** The run book's one install command works as written.

---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW22
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/ingest.ts
  - packages/cli/src/tools/ingest.ts
  - packages/cli/test/ingest.test.ts
supersedes: none
---

**What.** The card's Risks say the command asks the person to confirm before staging anything received; it only warned afterwards. Now `engram ingest stage --include-received` asks on stdin before any log is opened ("Do you have their consent to record it?"): only yes goes on; anything else, or no stdin, is a usage error with nothing staged; `--yes` answers beforehand; a dry run is not asked.

**Why.** Engram cannot check another person's consent; the person's statement is the only safeguard.

**Result.** `memory_ingest` with `include_received` answers a plan and a confirm token first, then stages; tests cover both surfaces.

**Consequence.** Under the lead's MCP rule nothing is refused to the delegated agent: the token is accountability, and the gate still decides each row.

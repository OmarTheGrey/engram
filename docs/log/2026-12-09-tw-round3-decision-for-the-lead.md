---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW-ROUND3
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/log/2026-12-09-tw17-decision-mcp-leakage-home.md
  - docs/log/2026-12-09-tw17-finding-agent-profile-suite.md
  - docs/decisions/0070-the-voice-profile.md
  - research/results/MANIFEST.md
supersedes: none
---

**What.** Two choices the orchestrating session kept, which the lead may overturn. First, `research/results/h1-leakage.json` keeps card E8.16's suite as its MCP surface; the agent profile's probes are not folded in. Second, a grantee may read the lines of a confirmed voice (ADR 0070, decision 4(c)).

**Why.** Folding the agent profile in would redefine a registered row's MCP count for every tool, beyond one card (card TW17's decision). A confirmed voice is the person's own statement, and a grant is the person's consent (ADR 0034); the grantee still cannot draft as them.

**Result.** The agent profile's suite probes every twin tool with no leak, outside any results row. A voice grant is recorded as the person's own act, in their record of who was told what.

**Consequence.** Both are named for the lead; a backlog row holds the first.

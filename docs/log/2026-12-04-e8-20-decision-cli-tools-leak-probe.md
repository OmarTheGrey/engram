---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/mcp-cli-tools.test.ts
  - research/configs/leakage.json
supersedes: none
---

**What.** The CLI tools' leak probe is its own test: every CLI tool that reads the log or a store runs through the MCP client as a non-member of the canaries' scopes, each must run, and no answer carries a canary or an item id; it is not added to `research/configs/leakage.json`'s suites.

**Why.** ADR 0060 kept the agent profile's suite out of the leakage row with a backlog row to fold both in at once; folding only this card's would count half the agent profile.

**Result.** No leak; the five tools it does not run (a revoke, a rotation, a verification of a report or receipt, a signing key) read no item and are covered elsewhere.

**Consequence.** Backlog row to fold it in.

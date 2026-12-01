---
date: 2026-12-01
author: claude-agent
type: decision
card: E8.8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/log/2026-12-01-e8-8-finding-mcp-source-over-server.md
  - docs/log/2026-12-01-e8-8-failure-mcp-review-over-server.md
supersedes: none
---

**What.** How each finding of the independent review of E8.8 was resolved: E8.8-3 refused `--review` with `--server`; E8.8-1 and E8.8-2 gained the stale-pin tests on the inspector, the refuse route and `review reject`; E8.8-4 seeded pending requests in the leak workspace; E8.8-5 takes `#key=` only as the whole hash, stripped first, also on a hash change; E8.8-7 stops the TUI offering approve on a drift restore; E8.8-8 the fixture uses `--note`; E8.8-6 and E8.8-9 are findings.

**Why.** The coordinator asked for a fix pass, each fix with a test that fails without it.

**Result.** Each step is its own commit with its own test, mutation-checked with the vitest module cache off.

**Consequence.** Nothing in core moved.

---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW7
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/mcp/src/agent/tools.ts
  - test/e2e/twin.e2e.test.ts
  - NOTICE
supersedes: none
---

**What.** The rebase of branch tw7-keyed-slots onto main at 37f4ab63 (cards TW9 and TW39) conflicted in 24 files: both cards added a twin route, MCP tools, an instructions line, a NOTICE block, README lines, a consistency row (both named S18) and an e2e test at the same places.

**Why.** Taking both sides of a conflict joined the two additions at a tail they shared, so four code files lost a closing brace or the rest of card TW9's e2e test, and NOTICE lost Employee001's permission text.

**Result.** Each was fixed by hand: the closings restored, card TW9's e2e test made whole, NOTICE rebuilt as main's with card TW7's block appended, card TW7's consistency row renumbered S19 and the summary counts made 165. The generated files were taken from main and regenerated (`make api`, `make skill`); `tsc` and `make api-check` are clean.

**Consequence.** None.

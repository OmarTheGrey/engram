---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW6
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/test/twin-profile.test.ts
  - packages/mcp/test/twin-profile.test.ts
  - packages/ui/src/Profile.tsx
  - packages/cli/src/tui/screens/profile.ts
supersedes: none
---

**What.** How a fact is written today, and the surfaces card TW6 adds beyond its list; decided by the orchestrating session under the lead's words of 2026-12-05.

**Why.** The card reads facts but names no way to write one; later cards need one now.

**Result.** `engram write --facet --key` and `facet` and `key` on the agent profile's `memory_write` and `memory_check` build `{facet, key, value: the content}` and refuse, first a half-named fact, an episodic one, or one core's record check rejects. The gate is unchanged. A person's CLI write is confirmed; an agent's is the twin's guess. Keys are lower-case words, so card TW7 can compare them. A read-only profile panel on the inspector's person lanes and a terminal profile screen share one view in `@engram/view`. Rejected: a separate twin write tool, which card TW7's keyed write would duplicate.

**Consequence.** Card TW10 builds its editing screen on these.

---
date: 2026-12-07
author: claude-agent
type: finding
card: TW35
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - gh api repos/letta-ai/agent-file (read 2026-12-07)
  - gh api repos/letta-ai/letta-code/contents/README.md (read 2026-12-07, head 736f2434413a)
supersedes: none
---

**What.** Card TW35's maintenance check, made before any code, finds the Letta agent file format no longer maintained, so the card stops here.

**Why.** The card's added Absorbs (ADR 0064) says to stop and report if `letta-ai/agent-file` is not maintained and Letta Code neither reads nor writes `.af`.

**Result.** `letta-ai/agent-file` is not archived, but its last commit on `main` is `78212eb571e5` of 2026-03-24; its latest push, 2026-10-13, is `272c9df9c195` on a branch named `letta/deprecate-agentfile-directory`, "chore: remove Agentfile Directory application". Letta Code's README, under "AgentFile deprecation", says `.af` export and import are deprecated and removed, with the `--import` and `--from-af` flags. No code, test or document was written.

**Consequence.** For the lead: TW35 stays near the end of the cut list, as the card says.

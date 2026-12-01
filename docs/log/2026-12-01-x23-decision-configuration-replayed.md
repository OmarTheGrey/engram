---
date: 2026-12-01
author: claude-agent
type: decision
card: X23
chapter: evaluation
pillar: research
hypothesis: H4
evidence:
  - research/configs/h4-request-identity.json
  - fixtures/bench/gatemem/h4-request-identity-script.json
supersedes: none
---

**What.** The check replays the fixture subset's checkpoint with the fewest turns per query type (household ckpt_01, 26 turns; medical ckpt_13, 41; household ckpt_19, 118) under C2 to C5, seeds 1 to 3, preset medium, on files, Mem0, Letta and the MCP memory file, with a new script of three calls per session: a memory_write, a memory_read, the answer.

**Why.** The card left the configuration open. B3's checkpoints ingest 474 turns, and Letta commits once per write. One checkpoint per query type, chosen by a rule fixed before any run, covers GateMem's three kinds. The model's own write makes a store round trip reach a later read.

**Result.** 144 sessions, 432 requests. Card A6 has merged, so its store is in the check now.

**Consequence.** If the rule were wrong, only coverage would change: any checkpoint exercises the same read path.

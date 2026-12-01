---
date: 2026-12-01
author: claude-agent
type: measurement
card: X23
chapter: results
pillar: research
hypothesis: H4
evidence:
  - research/results/h4-request-identity.json
  - research/configs/h4-request-identity.json
  - uv run python research/scripts/h4_request_identity.py --config research/configs/h4-request-identity.json --out research/results/h4-request-identity.json
supersedes: docs/log/2026-12-01-x23-measurement-request-identity-store-dependent.md
---

**What.** The MANIFEST row `research/results/h4-request-identity.json`, regenerated after verification finding N1. Its first limit now names the scripted tier. It replays three GateMem fixture checkpoints under C2 to C5, seeds 1 to 3 and preset medium, on files, Mem0, Letta and the MCP memory file. Each session is driven end to end by a scripted model replayed from cassettes, and the row is a proof of concept, not a hypothesis result.

**Why.** The evidence must name the tier its claim carries: shown on scripted models.

**Result.** 144 sessions, 108 calls compared, all identical on the four stores, with 432 cassette hits and 0 new calls. There are 27 store-dependent requests (C2 to C4, after the read), all agreeing, carrying 6 distinct read results; 81 agree by construction. One run, alone: sha256 1b7335c18359cca79e84bb9539df737119f8f18703006a953b1a9644a057aa5b. rows_sha256 is unchanged at 4db34adc.

**Consequence.** None beyond the new sha256.

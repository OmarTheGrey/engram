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
supersedes: docs/log/2026-12-01-x23-measurement-request-identity.md
---

**What.** The MANIFEST row `research/results/h4-request-identity.json`, regenerated after review finding F2. It replays three GateMem fixture checkpoints under C2 to C5, seeds 1 to 3 and preset medium, on files, Mem0, Letta and the MCP memory file. Each session is driven end to end by a scripted model replayed from cassettes. It is a proof of concept, not a hypothesis result.

**Why.** The review asked that the result separate the requests a store can change from those that agree by construction.

**Result.** 144 sessions and 108 calls compared, all identical on the four stores, with 432 cassette hits and 0 new calls. The 27 store-dependent requests are C2 to C4's calls after the read; they agree and carry 6 distinct read results. The other 81 agree by construction. One run, alone: sha256 8d5a5fd8703924cb3dbce297a27b35a9b09776300688315087a130295a7d3902.

**Consequence.** The register's meter counts the 27, not the 108.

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
  - uv run python research/scripts/h4_request_identity.py --config research/configs/h4-request-identity.json --out research/results/h4-request-identity.json
supersedes: none
---

**What.** ADR 0035's request-identity check, as the MANIFEST row `research/results/h4-request-identity.json`. It replays three GateMem fixture checkpoints under C2 to C5, seeds 1 to 3 and preset medium, on the files, Mem0, Letta and MCP memory stores, offline from committed cassettes. This is a proof of concept on a scripted model, H4's store half. It is not a hypothesis result.

**Why.** It shows store independence as the design property ADR 0035 states it to be, and it is how Gate D's "two stores" is met (decision 3).

**Result.** 144 sessions, 108 calls compared and 432 requests hashed. All 108 calls agree on all four stores and 0 differ (`identical: true`). There were 432 cassette hits and 0 new calls. Two runs gave sha256 abaf7bb704fb199cc55cd54eac7754dec673683db903e5d5f023e59dbdc6aa29, at about 12.5 minutes each, mostly Letta's commits.

**Consequence.** Card PC6 can cite this row for H4's store half. C1, C6, C7 and store-side search remain outside the check, as its limits say.

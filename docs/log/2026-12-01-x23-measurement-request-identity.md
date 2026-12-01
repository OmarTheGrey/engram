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
supersedes: none
---

**What.** ADR 0035's request-identity check as the MANIFEST row `research/results/h4-request-identity.json`: three GateMem fixture checkpoints under C2 to C5, seeds 1 to 3, preset medium, on files, Mem0, Letta and the MCP memory file, offline from committed cassettes. A proof of concept on a scripted model, H4's store half, never a hypothesis result.

**Why.** It shows store independence, the design property ADR 0035 states, and meets Gate D's "two stores" (decision 3).

**Result.** 144 sessions, 108 calls compared, 432 requests hashed: all 108 agree on all four stores, 0 differ, `identical: true`; 432 cassette hits, 0 new calls. Two runs, about 12.5 minutes each (mostly Letta's commits), both sha256 f4eb03c79395ce78cd6021577fb3f5f98fb371a3c8f6a6af0cff4cd35fe4a783.

**Consequence.** Card PC6 can cite it for H4's store half; C1, C6, C7 and store-side search stay outside it.

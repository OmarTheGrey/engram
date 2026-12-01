---
date: 2026-12-01
author: claude-agent
type: decision
card: X23
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - research/configs/h4-request-identity.json
  - research/scripts/h4_request_identity.py
  - Makefile
supersedes: none
---

**What.** The research config holds the runner config it replays under `run`, beside the result's hypothesis, status, selection rule and limits. `make fixtures` records its cassettes by calling the check's own script with `--record`. When any request differs, or a call misses its cassette, node exits 1 and the Python script writes nothing.

**Why.** The card names one config file. A runner config is a strict schema and cannot carry the result's fields, so the runner config is nested inside the research config. A difference is a finding against ADR 0035 for the lead (the card's risk), never a committed result. `make test-repro` therefore fails loudly on one.

**Result.** The status is `proof of concept` with `"hypothesis": "H4"`: the result shows the design property on a scripted model and tests nothing. Card PC6's pilot is H4's policy-equivalence half.

**Consequence.** A store that broke identity would block the row until the cause was fixed or reported.

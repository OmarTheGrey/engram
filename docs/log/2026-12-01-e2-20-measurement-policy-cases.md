---
date: 2026-12-01
author: claude-agent
type: measurement
card: E2.20
chapter: results
pillar: govern
hypothesis: none
evidence:
  - research/results/h1-policy-cases.json
  - research/configs/policy-cases.json
  - research/results/MANIFEST.md
  - "uv run python research/scripts/policy_cases.py --config research/configs/policy-cases.json --out research/results/h1-policy-cases.json"
supersedes: none
---

**What.** Policy as code on the bundled policies. This is a proof of concept with no model, log or store in the loop, never a hypothesis result.

**Why.** Card E2.20 and the lead's request for reproducible proofs of concept.

**Result.** All 5 starter suites pass under their own policy, 109 of 109 cases. The medium suite under strict fails 19 of 22 cases, each explained. Of 10 diff pairs, 5 are within: strict in medium, medium in permissive, strict in permissive, twin in medium, knowledge in medium. The reverse preset pairs and both medium/medium-trust directions are not. 10 of 10 match the config's expectations. sha256 3e337e15ed0524a2bc55f47e97eeda1410eb4e1636f3eb6c6b299092f8d9dd39, MANIFEST commit 7835d1b3, byte-identical on a second run.

**Consequence.** The register and the results page carry the row as a proof of concept.

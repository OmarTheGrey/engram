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
supersedes: docs/log/2026-12-01-e2-20-measurement-policy-cases.md
---

**What.** The policy-as-code row regenerated after the review, on code merged with main through #190. This is a proof of concept with no model, log or store, never a hypothesis result.

**Why.** The ceiling now compares retention by what a sweep leaves active (review E2.20-7), and the cross row counts decisions apart from rule ids (E2.20-11).

**Result.** All 5 suites still pass, 109 of 109 cases. Medium's suite under strict fails 5 of 22, 3 on the decision; it had 19 failures on rule ids. Within pairs fall from 5 to 2 (twin and knowledge within medium). Strict within medium and medium and strict within permissive turned false on retention; the config's expectations were rewritten, and 10 of 10 pairs match. sha256 4421fd16c92943043eaa5f5facb008d301971a8e9deff942d49f05137598abb7, MANIFEST commit 56934f67, byte-identical on a second run. The leakage row reran byte for byte (414af1db...).

**Consequence.** The register, page and claims ledger cite the new bytes.

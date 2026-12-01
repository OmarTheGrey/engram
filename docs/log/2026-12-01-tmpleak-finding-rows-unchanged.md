---
date: 2026-12-01
author: claude-agent
type: finding
card: TMPLEAK
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/configs/h4-request-identity.json
  - research/configs/drift-fixture.json
  - uv run python research/scripts/h4_request_identity.py --config research/configs/h4-request-identity.json --out <scratch>/h4-request-identity.json
  - uv run python research/scripts/drift_fixture.py --config research/configs/drift-fixture.json --out <scratch>/h1-drift-fixture.json
supersedes: none
---

**What.** The MANIFEST rows the change can reach, rerun one at a time into a scratch folder: `h4-request-identity`, the only row that runs GateMem's probe, and `h1-drift-fixture`, which runs D3's replay sessions through card D4.

**Why.** The card must move no result: pi's stores in memory must change no request.

**Result.** `h1-drift-fixture`: 579fa43dffc7ca6123e2b9812a6f22886c1581a70dfd59e561f20ee62e6abb71, equal to its MANIFEST row. `h4-request-identity`: 1b7335c18359cca79e84bb9539df737119f8f18703006a953b1a9644a057aa5b, equal to its MANIFEST row.

**Consequence.** No MANIFEST row, cassette or register entry moves.

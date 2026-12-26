---
date: 2026-12-26
author: claude-orchestrator
type: measurement
card: GV21
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h1-crosswalk.json
  - research/configs/crosswalk.json
  - research/results/MANIFEST.md
  - docs/compliance/README.md
  - "uv run python research/scripts/crosswalk.py --config research/configs/crosswalk.json --out research/results/h1-crosswalk.json --table docs/compliance/README.md"
supersedes: docs/log/2026-12-26-gv55-measurement-crosswalk-c44.md
---

**What.** MANIFEST row `research/results/h1-crosswalk.json` rerun over card GV55's. C44's limits named `Date.now` for the Postgres worker; both transport files now read `performance.now` for their timeouts, and the limits say so. The test C44 names keeps card GV55's title.

**Why.** The limits must say which clock is read.

**Result.** A support artefact. 55 claims, 52 evidenced by 134 tests in 40 files, 3 not evidenced, 37 obligations, as before; only C44's limits changed. sha256 `6b79554c...`; the register, ledger and page rewritten.

**Consequence.** A later edit of the transport moves the test's pinned lines, not this row.

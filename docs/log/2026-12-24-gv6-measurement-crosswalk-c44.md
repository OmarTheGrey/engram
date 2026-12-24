---
date: 2026-12-24
author: claude-orchestrator
type: measurement
card: GV6
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h1-crosswalk.json
  - research/configs/crosswalk.json
  - research/results/MANIFEST.md
  - docs/compliance/README.md
  - "uv run python research/scripts/crosswalk.py --config research/configs/crosswalk.json --out research/results/h1-crosswalk.json --table docs/compliance/README.md"
supersedes: docs/log/2026-12-08-tw15-measurement-crosswalk-c55-fix-pass.md
---

**What.** MANIFEST row `research/results/h1-crosswalk.json` rerun at GV6's merge. Claim C44 named a test of `scripts/test/core-determinism-rule.test.ts` by a title holding the Date.now lines of the Postgres transport, which GV6 moved (34, 41, 54 and 211, 229 became 40, 47, 60 and 250, 268), so `test_every_test_the_committed_crosswalk_names_is_evidence` failed. C44's test title and limits now name the counts, the lines staying pinned in the test's assertions.

**Why.** A named test must exist; the title moved with the transport.

**Result.** A support artefact. 55 claims, 52 evidenced by 134 tests in 40 files, 3 not evidenced, 37 obligations, as before; only C44's limits and test title changed. sha256 `ac7ee537...`; the register, ledger and page rewritten.

**Consequence.** A later edit of the transport moves only the test's assertions, not this row.

---
date: 2026-12-01
author: claude-agent
type: measurement
card: E9.14
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/configs/audit-report.json
  - research/configs/leakage.json
  - research/results/h1-audit-report.json
  - research/results/h1-leakage.json
  - uv run python research/scripts/audit_report.py --config research/configs/audit-report.json --out <tmp>
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out <tmp>
supersedes: none
---

**What.** The two MANIFEST rows this change can reach were rerun alone, one at a time: `h1-audit-report.json` (its module now exports `headAt`) and `h1-leakage.json` (its CLI suite, `parity.test.ts`, gained two exemptions).

**Why.** The guard: no registered or committed result moves.

**Result.** Both reproduce byte for byte: h1-audit-report d5038406...0c5e and h1-leakage 414af1db...ecab, as in the MANIFEST. No registered preset, condition or config changes: the commands are new, and nothing calls `receipt.ts` but them.

**Consequence.** The orchestrator's full `make test-repro` covers the rest.

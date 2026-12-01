---
date: 2026-12-01
author: claude-agent
type: decision
card: PC1
chapter: design
pillar: research
hypothesis: H5
evidence:
  - docs/research/preregistration.md
  - docs/tasks/H5P.md
  - docs/log/2026-11-27-h5p-finding-cost-arithmetic.md
supersedes: none
---

**What.** Card H5P's drafted dollar bounds for the full-size H5 (billed and ledger dollars, and the per-session prices behind them) are removed from row 15 and the proposed section; the counts stay.

**Why.** The bounds priced gpt-4.1 as the simulator and came from arithmetic in a log entry, not from a results file; with terra as the simulator they no longer hold, and no script prices the full-size H5 on it. A figure typed by hand would break rule 9.

**Result.** The draft quotes only the cost table's own H5 total (`research/results/h2-cost-table.json`, `decided.totals.openrouter-prices.d-lead.by_hypothesis.H5`), labelled as priced on gpt-4.1, and points H5's pilot at `pilots.H5.cost` in the design row.

**Consequence.** The harness card's `COUNT=1` and the cost table give the bound before any full-size spend.

---
date: 2026-12-13
author: claude-orchestrator
type: change
card: PC13
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/interval_coverage.py
  - research/analysis/cluster.py
  - docs/research/preregistration.md
  - docs/research/label-audit.md
  - research/scripts/label_audit_agreement.py
supersedes: none
---

**What.** The fourth review's four findings closed: (1) a committed coverage simulation (`research/scripts/interval_coverage.py`, its own MANIFEST row) chose the registered interval, the cluster-level bound always for rates and paired differences, and the Interval amendment says so, with the cost in width; (2) Tango's term corrected and tested against a direct numerical solution; (3) the randomisation test's smallest p, what it cannot conclude, and the shifted test's symmetry assumption stated for H1 and H2, with a level simulation under unequal cluster sizes; (4) the audit report and its guide say that deleting the record leaves no trace in the report.

**Why.** One blocking defect and three smaller, all before the `prereg-interim` tag.

**Result.** Pilot-run code edited: none. Registered bytes: unchanged but the new row and its register and claim. The tests were written beside the fixes; the Tango test fails on the old term.

**Consequence.** Ready for review.

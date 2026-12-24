---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV29
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - research/configs/perf-budget.json
  - docs/log/2026-12-24-gv29-finding-parity-band-wording.md
supersedes: none
---

**What.** Card GV29's final review left three non-blocking points. First, the Seeds rule's new exception gives its reason as "a wall-clock measurement is not exact", yet P10 (c) and P12 also run once, as the rule says; a reader could take the reason to cover every wall-clock entry. Adding "P10's cells and P12 run once, as the rule says" would bound it. Second, "fast-check seeds derived from each test's name" is loose: `seedFor` takes a label fixed in each test (such as `gv8-route-${backend.name}`), not the vitest name. Third, `guard.parity.why` and `guard.tolerance.why` in `perf-budget.json` still say the band is set by a rerun, while P10 fixes it at 1.5.

**Why.** Recorded at the merge.

**Result.** None blocks the merge; the third was already logged for card GV30.

**Consequence.** Card GV30, or the next card editing the proposals section, makes the two wording fixes and aligns the config.

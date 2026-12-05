---
date: 2026-12-05
author: claude-orchestrator
type: measurement
card: TW31
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h1-crosswalk.json
  - research/configs/crosswalk.json
  - research/results/MANIFEST.md
  - docs/compliance/README.md
  - "uv run python research/scripts/crosswalk.py --config research/configs/crosswalk.json --out research/results/h1-crosswalk.json --table docs/compliance/README.md"
supersedes: docs/log/2026-12-03-ld3-measurement-crosswalk-c50.md
---

**What.** MANIFEST row `research/results/h1-crosswalk.json` rerun alone on branch tw31-portability-classes after card TW31 added claim C54, the portability classes, citing GDPR Article 20(1) with four tests, and corrected the stale sentence on Article 20 in `docs/compliance/README.md`.

**Why.** A new claim moves the crosswalk, an unregistered support artefact the card names.

**Result.** A support artefact, not a hypothesis result. `summary`: 54 claims, 51 evidenced by 122 tests in 39 files, not evidenced C30, C50 and C51 as before, 34 obligations; the only change is C54's row, and the README's generated table gained it. sha256 `902f9218...`, MANIFEST commit 1efba6fc; a second run, and a third after the rebase onto main at aac8bb68, gave the same bytes.

**Consequence.** The register cites the new bytes.

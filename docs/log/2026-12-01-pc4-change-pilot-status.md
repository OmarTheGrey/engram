---
date: 2026-12-01
author: claude-agent
type: change
card: PC4
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/results_register.py
  - research/scripts/results_page.py
  - research/tests/test_results_register.py
  - research/tests/test_results_page.py
  - docs/research/results.md
  - docs/research/results.html
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
supersedes: none
---

**What.** The results register and the results page gain the status `pilot` (ADR 0054, decision 4), with its one-line meaning and a heading of its own; no row uses it yet.

**Why.** Card PC5's H1 pilot needs a status to carry, and a pilot estimates without testing, so it must not sit among hypothesis results.

**Result.** `pilot` is in STATUSES and not in HYPOTHESIS_RESULTS. The register renders pilot rows under "Pilots", apart from the hypothesis groups, and says "No pilot row is committed yet." The page has a Pilots section beside the proofs of concept, linked from the pilot's hypothesis. Both refuse a pilot serving no hypothesis; the page also refuses one without a title. Seven new tests; `uv run pytest research/tests/test_results_register.py research/tests/test_results_page.py`: 58 passed. Mutation: rendering pilots under their hypothesis fails `test_a_pilot_row_has_its_own_heading`.

**Consequence.** Card PC5 adds its row with status `pilot`, a title and its hypothesis.

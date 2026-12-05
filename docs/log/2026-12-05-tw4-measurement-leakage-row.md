---
date: 2026-12-05
author: claude-orchestrator
type: measurement
card: TW4
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json
supersedes: docs/log/2026-12-04-e8-20-measurement-leakage.md
---

**What.** The proof-of-concept row `research/results/h1-leakage.json` rerun alone on branch tw4-attestation-view (main at bda5d83e), so the HTTP suite probes card TW4's route, POST /events/attestations: the whole timeline, a page, and every seq of the canary log and past it by name. A proof of concept on fixtures, never a hypothesis result.

**Why.** The suite holds every route to a probe; main's row (3,588 probes) did not count this one.

**Result.** HTTP probes 1,368 to 1,392 (each of the four probe actors 6 more, three probes in two passes), the member control 332 to 338, 3,612 probes in all, leaks 0, suite passed; sha256 12c308aea11a4c48d04295542f3c7795845559150267a06926e813935fb38dd8, MANIFEST commit acd7ffef (the branch rebased onto main at 34f8ba98, card TW3 in); a second run, and a third after the review fix pass, gave the same bytes.

**Consequence.** The register, the results page and the claims ledger cite the new bytes.

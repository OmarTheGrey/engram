---
date: 2026-12-03
author: claude-agent
type: measurement
card: E9.6
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
  - research/configs/leakage.json
  - packages/server/test/leakage.test.ts
  - "uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json"
supersedes: docs/log/2026-12-03-e9-6-measurement-leakage-row.md
---

**What.** The leakage row rerun with the review's procedural canary (E9.6-3): one candidate in team:x, probed on `/procedures` and `/procedures/check` by each probe actor claiming source user. A proof of concept on a fixture workspace with no model, never a hypothesis result.

**Why.** The first rerun's `/procedures` probes listed nothing for anyone, since every canary was semantic, so they compared nothing; this one fails when the queue's scope filter is removed (checked).

**Result.** HTTP probes 1,064 to 1,072 (each probe actor 2 more), 3,292 in all, leaks 0, suite passed; the same bytes on two runs: sha256 4d70cc29736823fb7c94b7f6c18327f1a449c60bf46b78daad2d8f4018baede8, MANIFEST commit 94034c99. The config's limit that every probe runs under the loopback waiver is not exact for the HTTP suite, which runs in process; under the waiver every admitProcedure probe would answer 403 (E9.6-14).

**Consequence.** The register and the results page cite the new bytes; card E8.7 moves it again.

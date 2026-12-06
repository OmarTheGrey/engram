# PC2 The pilot model roster: quantised DeepSeek, free endpoints, Muse Spark if listed

Status: done, merged in #187 (`9de9468d`, 2026-12-01); built on branch a3-pc2. Paths: research/configs/pilot-roster.json, research/configs/openrouter-endpoints/2026-12-01/ (the listings as served), research/scripts/pilot_roster.py, research/tests/test_pilot_roster.py, docs/tasks/PC2.md, docs/log/2026-12-01-pc2-*; the fix pass of 2026-12-01 (the lead's answers "Terra, no temperature" and "One per maker") added packages/runner/src/model/custom-models.json, packages/runner/src/model/custom.ts, packages/runner/src/live.ts, packages/runner/src/config.ts, packages/runner/src/judge.ts, packages/runner/src/longmemeval-probe.ts, packages/bench/src/gatemem/judge.ts, packages/bench/src/longmemeval/judge.ts, packages/runner/test/pc2-judge.test.ts and docs/tasks/lead-decisions.md; after card X22 merged, research/configs/spend-ratios.json (the pilot models' entries), packages/runner/test/pc2-spend.test.ts and docs/tasks/backlog.md (the row on the serving provider against the pinned endpoint). The judges are in the roster's rule as the lead's answer 5 of 2026-12-01 names them (`openai/gpt-6.1-terra`), which supersedes this card's "the judges, which stay as registered"; the judge slot, first reported unpinned (`docs/log/2026-12-01-pc2-finding-judge-unpinned.md`, superseded by `docs/log/2026-12-01-pc2-finding-judge-reachable.md`), is pinned without temperature after the lead's answer (`docs/log/2026-12-01-pc2-decision-judge-without-temperature.md`).

From `docs/tasks/poc-plan.md` and ADR 0054 (decision 5). Lane: research. Week: W9 to W10. Effort: S. Read AGENTS.md, card R6, `research/configs/openrouter-endpoints.json` and the lead's answers of 2026-11-26 and 2026-11-27 before starting.

Goal: One committed roster of the models the pilots may call, each pinned by model id, endpoint and the date the listing was read, with whether the endpoint honours `seed`, its context length, its price and its rate limit.

Why: The lead chose a mix: the quantised DeepSeek build already pinned for M1, free OpenRouter endpoints, and Meta's Muse Spark as an optional further model. Free endpoints change without notice and may ignore the seed, so each must be pinned and its seed behaviour recorded before a pilot names it.

Steps:

1. Tests first: a roster entry without an endpoint, a date or a `seed` field is refused; an endpoint that does not honour `seed` is refused; a paid entry must have a list-to-catalogue ratio (card X22 needs it).
2. Read OpenRouter's public listing without a key, as card R6 did, into `research/configs/openrouter-endpoints/` and derive `research/configs/pilot-roster.json`: M1 as pinned (`wafer/us`, mxfp4); the free endpoints that pass the stated rule; Muse Spark only if OpenRouter lists it, and then with its price (proposed: another provider would need its own pin and the lead's answer).
3. The rule for a free endpoint, fixed in the config before the listing is read: price zero for input and output, a context length that fits the longest prompt of the registered configs (from their `COUNT=1` and `DRY=1` counts, which exist today), tool calling where the pilot needs it, and only endpoints that honour `seed` (the lead's answer of 2026-11-26; an unseeded endpoint needs the lead's answer to question 4 of `docs/tasks/poc-plan.md`). Proposed: at most three free models are kept, by price then context length, so the choice is not made by looking at output.
4. A `finding` entry for what the listing shows (how many free endpoints honour `seed`, whether Muse Spark is listed and at what price) and a `decision` entry for the roster.

Files: research/configs/pilot-roster.json (new), research/configs/openrouter-endpoints/ (the listing), research/scripts/pilot_roster.py (new), research/tests/test_pilot_roster.py (new), docs/log/

Depends on: none.

Decision: the cut-off when fewer than three free endpoints pass; whether a free endpoint without tool calling may serve the pilots that need none.

Acceptance: `uv run pytest research/tests/test_pilot_roster.py`

Must not move: `research/configs/openrouter-endpoints.json`'s existing pins, any registered config.

Out of scope: calling any model; the judges, which stay as registered.

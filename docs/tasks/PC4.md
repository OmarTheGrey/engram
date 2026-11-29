# PC4 The claims ledger: every thesis claim with its evidence tier

Status: planned, proof-of-concept programme (2026-11-29).

From `docs/tasks/poc-plan.md` and ADR 0054 (decision 3). Lane: research. Week: W10. Effort: M. Read AGENTS.md, `research/scripts/results_register.py`, `research/results/h1-crosswalk.json` and README.md's claims before starting.

Goal: `make claims-ledger` writes `docs/research/claims.md` from `research/configs/claims.json`: every claim the thesis and the READMEs make, each with its tier (proved, measured model-free, shown on scripted models, shown at pilot size, not shown), the MANIFEST rows or tests behind it, and the strongest wording that tier allows.

Why: The lead's aim is a project proven "in its entirety" and valid. That is checkable only if each claim is tied to its evidence and no sentence says more than its tier. The register lists results; nothing yet lists claims.

Steps:

1. Tests first: a claim with no evidence path is refused unless its tier is `not shown`; a claim's tier cannot be stronger than the weakest status among its rows (a `pilot` row cannot back a `proved` claim); every path exists and every MANIFEST row hashes; the ledger is byte-stable.
2. Seed the config from what exists: the invariants, the Cedar proofs and the Quint replay (proved); the reach, leak, mutation, fault, red-team, residue, speed and cost rows (measured model-free); the fixture runs of GateMem, LongMemEval, MERIT, tau2-bench, the lints and Distill (scripted); H1 to H5's behavioural claims (`not shown` until its pilot lands, then `shown at pilot size`).
3. A check that greps README.md, `docs/research/positioning.md` and the thesis drafts for the config's banned phrasings per tier (for example "supports H1" for anything below a confirmatory test), failing on a hit. It runs in `make lint-docs`.
4. The Makefile target, its line in AGENTS.md and CLAUDE.md, and `CHECK=1` for a stale ledger.

Files: research/configs/claims.json, research/scripts/claims_ledger.py, research/tests/test_claims_ledger.py, docs/research/claims.md, Makefile, scripts/ (the phrasing check), AGENTS.md, CLAUDE.md, docs/log/

Depends on: none; cards PC5 to PC9 each move their claim's tier in their own PR.

Decision: the list of claims (what counts as one); the banned phrasings per tier.

Acceptance: `make claims-ledger CHECK=1`, `uv run pytest research/tests/test_claims_ledger.py`, `make lint-docs`

Must not move: any MANIFEST row.

Out of scope: new measurements; the compliance crosswalk, which stays its own artefact.

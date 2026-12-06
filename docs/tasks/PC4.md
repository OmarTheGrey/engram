# PC4 The claims ledger: every thesis claim with its evidence tier

Status: done, merged in #188 (`a8c3b911`, 2026-12-01); built on branch a3-pc4. Paths: research/configs/claims.json, research/scripts/claims_ledger.py, research/tests/test_claims_ledger.py, docs/research/claims.md, scripts/check-claims.ts, scripts/test/check-claims.test.ts, research/scripts/results_register.py, research/scripts/results_page.py, their tests, docs/research/results.md and results.html, Makefile, AGENTS.md, CLAUDE.md, README.md and docs/research/positioning.md (one sentence each), docs/conventions/documentation.md (rule 3), docs/log/2026-12-01-pc4-*.md (nine of them restating the measurement entries make thesis refused), research/thesis/drafts (regenerated). Planned 2026-11-29, proof-of-concept programme.

From `docs/tasks/poc-plan.md` and ADR 0054 (decision 3). Lane: research. Week: W10. Effort: M. Read AGENTS.md, `research/scripts/results_register.py`, `research/results/h1-crosswalk.json` and README.md's claims before starting.

Goal: `make claims-ledger` writes `docs/research/claims.md` from `research/configs/claims.json`: every claim the thesis and the READMEs make, each with its tier (proved, measured model-free, shown on scripted models, shown at pilot size, not shown), the MANIFEST rows or tests behind it, and the strongest wording that tier allows.

Why: The lead's aim is a project proven "in its entirety" and valid. That is checkable only if each claim is tied to its evidence and no sentence says more than its tier. The register lists results; nothing yet lists claims.

Steps:

1. Tests first: a claim with no evidence path is refused unless its tier is `not shown`; a claim's tier cannot be stronger than the weakest status among its rows (a `pilot` row cannot back a `proved` claim); every path exists and every MANIFEST row hashes; the ledger is byte-stable.
2. Seed the config from what exists: the Cedar proofs, each as a proof of the export and modulo grants, and the bounded model check of the Quint model (proved or model-checked); the invariants and the Quint traces replayed on the plane, the reach, leak, mutation, fault, red-team, residue, speed and cost rows (measured model-free); the fixture runs of GateMem, LongMemEval, MERIT, tau2-bench, the lints and Distill (scripted); H1 to H5's behavioural claims (`not shown` until its pilot lands, then `shown at pilot size`).
3. A check that greps README.md, `docs/research/positioning.md` and the thesis drafts for the config's banned phrasings per tier (for example "supports H1" for anything below a confirmatory test), failing on a hit. It runs in `make lint-docs`.
4. The `pilot` status (ADR 0054, decision 4) added to the results register and the results page, with its one-line meaning and its own heading, so that card PC5's row has a status to carry; no row uses it yet.
5. The Makefile target, its line in AGENTS.md and CLAUDE.md, and `CHECK=1` for a stale ledger.

Files: research/configs/claims.json, research/scripts/claims_ledger.py, research/tests/test_claims_ledger.py, docs/research/claims.md, research/scripts/results_register.py, research/scripts/results_page.py, research/tests/test_results_register.py, docs/research/results.md, docs/research/results.html, Makefile, scripts/ (the phrasing check), AGENTS.md, CLAUDE.md, docs/log/

Depends on: none; cards PC5 to PC9 each move their claim's tier in their own PR.

Decision: the list of claims (what counts as one); the banned phrasings per tier.

Acceptance: `make claims-ledger CHECK=1`, `uv run pytest research/tests/test_claims_ledger.py`, `make lint-docs`

Must not move: any MANIFEST row.

Out of scope: new measurements; the compliance crosswalk, which stays its own artefact.

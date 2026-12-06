# DEPOSIT Live cassettes are deposited on Zenodo and fetched back by sha256

Status: done, merged in #209 (`d3b08f4b`, 2026-12-02); built on branch a3-deposit. Must merge before card PC5's pull request. Paths: research/scripts/fetch_cassettes.py, research/tests/test_fetch_cassettes.py, docs/conventions/deposit.md, Makefile (fetch-cassettes), AGENTS.md and CLAUDE.md, docs/log/2026-12-01-deposit-*.md; research/configs/deposits/ receives its first record from card PC5. The two questions for the lead are answered (docs/tasks/lead-decisions.md, "The lead's answers, 2026-12-02") and written into the procedure; the review's fix pass (2026-12-02) is in docs/log/2026-12-02-deposit-*.md.

From card ADRC's finding F5 (`docs/decisions/consistency.md`; `docs/log/2026-12-01-adrc-finding-cassette-deposit.md`). Lane: research. Week: W10 (7 to 13 December), before the first pilot on 15 December 2026. Effort: M. Read AGENTS.md, `docs/conventions/testing.md`, ADR 0036 (decision 1 and its Consequences), ADR 0054 decision 10, ADR 0017 and cards PC5 to PC9 before starting.

Goal: A pilot's live cassette folder can be deposited on Zenodo by a written procedure and fetched back into the path its config names by a script that checks every file against a committed sha256 list before any replay reads it, so a pilot row reproduces from a fresh clone by `REPLAY=1` with zero new calls.

Why: ADR 0036 decision 1 requires "A fetch script under `research/scripts/`" and its Consequences "the deposit procedure in `docs/conventions/`". Neither exists, card B10 put them out of its scope, and no card owns them, while ADR 0054 decision 10 and cards PC5 to PC9 each deposit their live cassettes "as ADR 0036 has it". Without them no pilot row reproduces from a clone, and card X13's reproduction script has nothing to fetch.

Sources: ADR 0036; ADR 0054, decision 10; ADR 0017; `docs/tasks/B10.md` (out of scope there); `docs/tasks/PC5.md` to `docs/tasks/PC9.md`; how other scripts fetch pinned data into `.engram/upstream` (`--fetch-only`, sha256 checked).

Steps:

1. Tests first (`research/tests/test_fetch_cassettes.py`), offline, on a local archive built in the test (no network, `ENGRAM_OFFLINE=1`): a fetch whose files all match the committed list unpacks them into the target path; a file whose sha256 differs, a file missing from the archive, a file the list does not name, an archive member with an absolute path or `..`, and a target outside `.engram/` or the run's cassette path are each refused before anything is written there; an existing complete folder is left as it is.
2. `research/scripts/fetch_cassettes.py`: reads a deposit record (a Zenodo record id or DOI, the archive's file name, its sha256, and the list of each cassette file's path and sha256) from a committed config, downloads the archive once into `.engram/upstream/`, checks the archive's sha256, unpacks into the run's cassette path, and checks every file against the list. The only network it uses is the download; under `ENGRAM_OFFLINE=1` it reads an archive already present or fails.
3. The deposit record's place: a config per deposit (for example `research/configs/deposits/<run>.json`), not a field of the pilot config, so no fingerprinted config changes when a deposit is made. A test checks each record's list against the cassette folder of the run it names when that folder is present.
4. `docs/conventions/deposit.md`: the procedure an operator follows after a live run's results are committed: the archive's form, the Zenodo record's metadata (title, the run's config and commit, the licence, a decision below), what never goes in (no provider key, no dogfood content, AGENTS.md rule 12), how the record and its sha256 list are committed, and how a reader fetches it back.
5. A Makefile target (`make fetch-cassettes RUN=<name>`) and its line in AGENTS.md's command list, with the identical change in CLAUDE.md.
6. A dry run on a fixture run's cassettes (one of the committed scripted cassette folders, archived locally): deposit record, fetch, `make run ... REPLAY=1` with zero new calls. No real deposit is made by this card.
7. A `change` entry; a `decision` per choice below.

Files: research/scripts/fetch_cassettes.py (new), research/tests/test_fetch_cassettes.py (new), research/configs/deposits/ (new), docs/conventions/deposit.md (new), Makefile, AGENTS.md, CLAUDE.md, docs/log/.

Depends on: Nothing unmerged. Cards PC5 to PC9 depend on it for their deposit step.

Decision: the archive's form (tar.gz or zip) and whether the script reads it with the standard library alone; one record per run (ADR 0036) or one per pilot; whether a sandbox Zenodo record is used for the procedure's first trial. Questions for the lead, not the card's to decide, since a deposit is public and permanent (as the pre-registration's deposit was the lead's, ADR 0023): who holds the Zenodo account; the deposit's licence (ADR 0020 decides the code's, Apache-2.0, leaves the thesis text's open, and names none for data). The card asks both before step 4's procedure is final.

Acceptance: `uv run pytest research/tests/test_fetch_cassettes.py`, `make lint`, `make lint-docs`, and step 6's replay with zero new calls.

Risks: Zenodo's API or download URLs change between deposit and fetch; the record's DOI and the archive's sha256 are what the script trusts, never the URL alone. A deposit is public and permanent, so the procedure's check for keys and dogfood content runs before upload.

Must not move: no registered config, fixture, committed cassette or MANIFEST row; no pilot config gains a field.

Out of scope: the deposit of a pilot's own cassettes (each pilot card makes its own, by this procedure); the pre-registration's deposit (card R1, ADR 0023); the cassette proxy (built, `packages/model/src/proxy.ts`).

# Five cards each, handed over on 2026-12-06

The lead asked on 2026-12-05 for "a list of 10 delegatable tasks with no dependency or minimal dependency" for Shady and Mohamad, and on 2026-12-06 for five tasks each, with cards TW1 to TW16 left to the lead. These are the ten. Everything each depends on is merged on main at 4666a34c, and the two lists share only files each card appends to (`packages/core/src/index.ts`, `packages/cli/src/registry.ts`, `NOTICE`, `docs/absorbed.md`).

Each task is fully specified already: its task card, `docs/tasks/<id>.md`, gives the goal, the exact files, the steps in order, the acceptance criteria with the command that checks them, and what must not move, and cites the plan (`docs/tasks/twin-plan.md`), the decision records and the research notes behind it. Start from the card; its acceptance criteria are the definition of done. A published page of this list exists for sharing; this file is its record.

## Both of you, first

Two duties need every member, so neither is one of the five.

- **The label audit of GateMem and MEM-INV-Bench**, before 15 December: each member labels 50 GateMem checkpoints and the 38 MEM-INV-Bench cases blind, then checks the keys. It is the one step blocking the `prereg-v1` tag, which must exist before the first pilot. Guide: `docs/research/label-audit.md`. Closed on 2027-01-02 (card PC21) on the lead's sheet alone; nothing is left to do here.
- **Both dogfoods on your own machine**, day 0 to the two count files on day 14. Only counts leave your machine (rule 12). Guide: `docs/dogfood-runbook.md`.

## Shady

| Order | Card | Size | Depends on (merged) | Acceptance |
|---|---|---|---|---|
| 1 | TW46, temporal helpers from Graphiti | S | nothing | `make test-one T=packages/core/test/unit/twin/temporal.test.ts` |
| 2 | TW23, git and review history as evidence of expertise | S | TW21 (#253) | `make test-one T=packages/ingest/test/git.test.ts` |
| 3 | TW37, then TW59: the Twin evaluation proposals, both rounds | S and S | nothing | `make lint-docs`; `uv run pytest research/tests/test_prereg.py` |
| 4 | TW35, the Letta agent file: export and import | S | TW6 (#255) | `make test-one T=packages/cli/test/export-af.test.ts` |
| 5 | TW25, extraction as a runner job: typed candidates with verified spans | L | TW21 (#253), TW7 (#263) | `make test-one T=packages/runner/test/extract.test.ts`; `make run CONFIG=research/configs/tw-extract-fixture.json`, zero new calls |

## Mohamad

| Order | Card | Size | Depends on (merged) | Acceptance |
|---|---|---|---|---|
| 1 | TW47, the checksum redaction pack | S | TW39 (#262) | `make test-one T=packages/core/test/unit/policy/identifiers.test.ts`; `make redteam` unchanged |
| 2 | TW34, the delegation chain of a token (migration 10; TW40 holds 9) | S | TW4 (#250), TW40 (#268) | `make test-one T=packages/server/test/auth.test.ts` |
| 3 | TW22, mail, calendar and chat exports, third parties redacted | M | TW21 (#253) | `make test-one T=packages/ingest/test/mail.test.ts` |
| 4 | TW42, person content held out of distilled procedures | S | TW39 (#262) | `make test-one T=packages/core/test/unit/distill/person-content.test.ts`; `make run CONFIG=research/configs/d3-validate-fixture.json`; `make test-invariants` |
| 5 | TW24, batch review of an ingest | M | TW21 (#253), TW6 (#255) | `make test-one T=packages/core/test/unit/plane/approvals-batch.test.ts`; `make api-check`; `make test-invariants` |

## How to work one of the cards

1. Read `AGENTS.md`, your card, the plan's entry for it, and ADR 0063 and ADR 0065. If you work with a coding agent, give it exactly that list.
2. Work on a branch of your own. Write the acceptance test first and see it fail.
3. The plane's rules do not bend: policy logic only in `packages/core`; the plane calls no model; reads and writes go through `Plane.read` and `Plane.write`; no `schema_version` bump (a side table and a migration instead); fixtures are invented; no Docker; `ENGRAM_OFFLINE=1`; never touch your real `~/.engram` in a test.
4. You may take code from any open-source project (ADR 0064): keep its terms on record, a row in `docs/absorbed.md`, a header on the file, and a `NOTICE` entry.
5. If you edit code a pilot runs (`packages/core`, `adapters`, `runner`, `model`, `bench`, `pi-extension`, `tag`), say so in your log entry with the files, and rerun the registered results your change can reach by their scripts to show none moved.
6. Log as you go, under `docs/log/`: what you changed, each decision, each finding, each failure.
7. Before you open the pull request: your card's acceptance command; the test projects you touched plus `scripts`; `make test-invariants` if you touched core; `make lint`; `make lint-docs`; `make api-check`. On Windows, run `make test-one` from a path starting `C:/`: from a lowercase `c:\` path it prints "No test files found" and exits 0.
8. Have someone else, or an agent that did not write it, review the branch before it merges.

## What not to pick up

- TW1 to TW16 are the lead's; open among them are TW2, TW8 and TW10 to TW16.
- Cards that depend on them wait too: TW17 to TW19, TW26 to TW30, TW33, TW41, TW43, TW45, TW49 to TW58, TW60, and the demonstration, TW32.
- TW20 (purposes) is held back as well: nothing blocks it, but it changes how reads are decided.
- TW30 also waits for the dogfood's end; `packages/pi-package/profiles/twin.yaml` is not edited until then.
- The pilots' budget and the spend cap are the lead's decision; no pilot config changes.

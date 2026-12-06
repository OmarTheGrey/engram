# Ten tasks to hand over, 2026-12-06

The lead asked on 2026-12-05 for "a list of 10 delegatable tasks with no dependency or minimal dependency" for Shady and Mohamad to do themselves. These are the ten, written on 2026-12-06 once the cards then in work had merged. Each can start today: what it depends on is merged. Three need no code at all. The other seven are task cards of the Twin plan (`docs/tasks/twin-plan.md`), each with its own file that says the goal, the files, the acceptance command and what must not move.

The split below is a suggestion that keeps the two of you out of each other's files; swap as you like.

## The ten

| # | Task | Who (suggested) | Size | Depends on | Done when |
|---|---|---|---|---|---|
| 1 | The label audit of GateMem and MEM-INV-Bench | both, each alone | half a day each | nothing | both phases filed as `docs/research/label-audit.md` describes |
| 2 | Run both dogfoods on your own machine for two weeks | both | 30 minutes on day 0, then minutes a day | nothing | the two count files sent on day 14 (`docs/dogfood-runbook.md`) |
| 3 | Try the twin as a person would, and write down what breaks | both | two hours | nothing | a findings list in the log |
| 4 | TW2, the records agree | Shady | S | TW1, TW38 (merged) | `make lint-docs` |
| 5 | TW37, then TW59: the evaluation proposals written into the pre-registration | Shady | S and S | nothing | `make lint-docs`; `uv run pytest research/tests -q` |
| 6 | TW23, git and review history as evidence of expertise | Shady | S | TW21 (merged) | `make test-one T=packages/ingest/test/git.test.ts` |
| 7 | TW46, the temporal helpers from Graphiti | Shady | S | nothing | the card's acceptance test |
| 8 | TW22, mail, calendar and chat exports, third parties redacted | Mohamad | M | TW21 (merged) | `make test-one T=packages/ingest/test/mail.test.ts` |
| 9 | TW34, the delegation chain of a token | Mohamad | S | TW4 and TW40 (merged) | the card's auth test |
| 10 | TW47, the checksum redaction pack | Mohamad | S | TW39 (merged) | the card's acceptance test |

Two spares, if one of the ten is blocked or finished early: TW12 (grant a facet: one act, many grants; S; depends on TW6 and TW3, both merged) and TW35 (the Letta agent file, export and import; S; depends on TW6, merged).

## What each one is

**1. The label audit.** The one step that blocks the `prereg-v1` tag, which must be made before the first pilot on 15 December. Each member labels 50 GateMem checkpoints and the 38 MEM-INV-Bench cases blind, then checks the keys. Nothing calls a model. The procedure, the commands and where to put your file are in `docs/research/label-audit.md`. Do not look at each other's labels before both are in.

**2. The dogfoods.** `docs/dogfood-runbook.md` takes you from day 0 to the two count files on day 14. Only counts leave your machine. Two things changed on 2026-12-05 and the run book says so: the report's format numbers (the twin report is now format 8, with landings 9), and a grant on a memory you have not yet accepted is refused (accept it first, then grant it).

**3. Try the twin.** On a scratch workspace of your own, with invented content only, walk what is merged and note anything confusing, wrong or ugly: `engram twin interview` (answer a few questions, quit, run it again and see it resume); `engram twin profile`; `engram write --facet preferences --key meetings --content "..."` twice with different values, then the profile at a past time; `engram ingest scan` and `engram ingest stage --dry-run` on a folder of your own agent sessions (nothing is written by either); `engram events --attestations`; and, if your machine has a graphics card, `make local-model` once (2.5 GB) and `make local-model-demo`. Write what you find as `finding` entries under `docs/log/`, one per thing, in the format of `docs/conventions/documentation.md`. Never paste your own memories or sessions into an entry: counts and descriptions only (rule 12).

**4. TW2, the records agree.** Documents only. Three decision records (0034, 0042, 0049) still say no agent surface can grant or accept, which ADR 0060 changed; some backlog rows and card status lines are stale. The card lists each stale statement with the true one and its evidence. Since the card was written, every Twin card merged on 2026-12-05 also needs its status line set to done with its pull request number; the roadmap's Twin table has them.

**5. TW37 and TW59, the evaluation proposals.** Documents only. Write the proposed measurements of a twin's fidelity and leakage into the pre-registration's section "Proposed amendments, not yet registered", in the form of the entries already there. They are proposals: nothing is registered, pinned or run, and whether to register one is the lead's decision. TW37 first (three proposals), then TW59 (six more).

**6. TW23, git history.** A reader for the new `packages/ingest` (card TW21 built the package and its first five readers: copy their shape): the person's own commit messages as candidates, and plain counts per path and period, through the `git` binary. Synthetic repositories built in the test only.

**7. TW46, Graphiti's temporal helpers.** Three small pure functions ported into core from Graphiti (Apache-2.0): spotting a contradiction between two dated facts, reading a stated time, and near-duplicate detection. No model, no store. The card names the functions and where each lands.

**8. TW22, mail, calendar and chat exports.** Three more readers for `packages/ingest`: mbox and EML mail (the `postal-mime` package), ICS calendars (`ical.js`), a Slack export. The rule that matters: only the person's own words are staged; quoted text is stripped; other people's addresses and names inside the person's text become stable placeholders. The test counts third-party identifiers reaching a shareable row, and the count must be zero.

**9. TW34, the delegation chain of a token.** When a login token says "this agent acts for this person" (the `act` claim of RFC 8693), record it beside the event and show it in the "whose act" column card TW4 added. It never changes who the actor is. It adds a column, so it comes with a migration: the next number after card TW40's migration 9 (#268), on SQLite and Postgres both.

**10. TW47, the checksum redaction pack.** Detectors for identifiers and payment numbers that are validated by their check digits (so a random number is not flagged), ported from Doppelganger (MIT), behind a policy option that is off by default. The card says which detectors the plane already has, so you add only the missing ones.

## How to work one of the cards

1. Read `AGENTS.md`, your card `docs/tasks/<id>.md`, the plan's entry for it, and ADR 0063 and ADR 0065. If you work with a coding agent, give it exactly that list.
2. Work on a branch of your own. Write the acceptance test first and see it fail.
3. The plane's rules do not bend: policy logic only in `packages/core`; the plane calls no model; reads and writes go through `Plane.read` and `Plane.write`; no `schema_version` bump; fixtures are invented; no Docker; `ENGRAM_OFFLINE=1`; never touch your real `~/.engram` in a test.
4. You may take code from any open-source project (ADR 0064): keep its terms on record, a row in `docs/absorbed.md`, a header on the file, and a `NOTICE` entry for a copy or a licence outside the permissive list.
5. The pilots' code freeze is lifted. If you edit code a pilot runs (`packages/core`, `adapters`, `runner`, `model`, `bench`, `pi-extension`, `tag`), say so in your log entry with the files, and rerun the registered results your change can reach by their scripts to show none moved.
6. Log as you go, under `docs/log/`: what you changed, each decision, each thing you learned, each thing that failed. The lead asked for everything to be logged.
7. Before you open the pull request: your card's acceptance command; the test projects you touched plus `scripts`; `make test-invariants` if you touched core; `make lint`; `make lint-docs`; `make api-check`. If a whole project times out on a busy machine, rerun the files that timed out alone and say so.
8. Have someone else, or a second agent that did not write it, review the branch before it merges. Every card merged on 2026-12-05 had an independent review, and each review found something real.

## What not to pick up

Leave these to the lead or the orchestrating session for now, because they touch the plane's read and write paths or need a decision record: TW8 (the person's confirmation), TW11 (withhold and pause), TW13 (asking the twin), TW20 (purposes), TW28 (the leaver's lifecycle). And the pilots' budget: the first model's input price rose about ninefold on its listing, the pilots no longer fit under the spend cap as planned, and how to answer that is the lead's decision.

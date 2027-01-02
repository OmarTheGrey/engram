# Engram roadmap

> **Status: living document, subject to change.** This roadmap is the plan as of its date. Phases, cards, estimates, tooling and ordering will change if the team decides to, or finds a better approach. Known deltas since v1: the plane is built on pi (ADR 0001), so cards E0.1, E0.3, E8.1 and E8.3 are to be rewritten and cards PX1 to PX3 and RN1 to RN2 added (see `docs/decisions/README.md` and `docs/tasks/step-0.md`). Decisions that change this document are recorded as ADRs and entries under `docs/log/`. The repository copy is the current version; exported HTML and PDF are snapshots.

Twenty-six weeks, two tracks, four gates, sixty-one task cards, one script that regenerates every table.

Dates assume a start on Monday 5 October 2026 and submission in the last week of March 2027. If the department's calendar differs, the week numbers hold and the dates shift.

**Status: living document, subject to change.** This roadmap is the plan as of its date. Phases, cards, estimates, tooling and ordering will change if the team decides to, or finds a better approach. Known deltas since v1: the plane is built on pi (ADR 0001), so cards E0.1, E0.3, E8.1 and E8.3 are to be rewritten and cards PX1 to PX3 and RN1 to RN2 added (see docs/decisions/README.md and docs/tasks/step-0.md). Decisions that change this document are recorded as ADRs and log entries, and the current version always lives in the repository.

**The absorb plan, 2026-11-21.** Thirty pull requests were added from the absorb and state-of-the-art research of that day: twenty-six new cards, and cards B7, D1, D2 and D3 rewritten. The list, with why and how for each, is `docs/tasks/absorb-plan.md`; the cards are in the section "The absorb plan" under Task cards, their weeks under "The absorb plan in the week plan", and their cost under Effort budget. The plan moves D1 to D3 and B7 earlier than the week plan below says. Its eight decisions (items 49 to 56 of `docs/tasks/lead-decisions.md`) were closed the same day under the lead's delegation, and ADRs 0038 to 0041 accepted.

**The second absorb plan, 2026-11-25.** The lead asked for another thirty pull requests from the absorb research. They are `docs/tasks/absorb-plan-2.md`: twenty-eight new cards, and cards D4 and E8.8 rewritten. Their cards are in the section "The second absorb plan" under Task cards, their weeks under "The second absorb plan in the week plan", their cost under Effort budget. No card in it bumps `schema_version`. Its freeze between the `prereg-v1` tag and the merge of H1's shards is void since there are no shards: by the lead's answer 6 of 2026-12-01 its open cards merge when ready, and no code a pilot config runs changes between the merge of the last card that pilot depends on and its run.

**The answers of 2026-11-20.** The lead chose the three models, and the orchestrating session answered every other open decision under the lead's delegation (`docs/tasks/lead-decisions.md`, items 1 to 48 and the review cards' table). The answers card of 2026-11-21 carried them into the pre-registration, the ADRs and this roadmap: Gate C's undecided branch, Gate D's store and dogfood criteria, the dates, the variance bound, the spend ceiling and where the cassettes go. Two drafts were owed to the lead. The kill list's rewrite (item 26, proposed below) waited for the lead's approval. H5's prerequisites (item 30) are drafted by card H5P (#121, merged 2026-11-27) as a proposed amendment in `docs/research/preregistration.md` ("H5's prerequisites, drafted for the lead"), with twenty-two proposed values listed in `docs/tasks/H5P.md`; nothing is registered until the lead approves the text. Both drafts were decided on 2026-12-03 by card LD3, the orchestrating session under the lead's instruction of that day ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"): the kill list's rewrite accepted as drafted, and H5's values reviewed one by one, twenty-one accepted and one changed (`docs/tasks/H5P.md`).

1.  [Where things stand, 2026-12-03](#state)
2.  [Planning principles](#principles)
3.  [Phases and gates](#phases)
4.  [Timeline at a glance](#gantt)
5.  [Week by week](#weeks)
6.  [Task cards](#cards)
7.  [Dependency map](#deps)
8.  [Effort budget](#effort)
9.  [Compute and data budget](#compute)
10. [Conventions and definition of done](#conventions)
11. [Writing schedule](#writing)
12. [Risk triggers and the kill list](#risks)
13. [Appendix: deferred items](#appendix)

## The proof-of-concept programme, 2026-11-29

**The lead's amendment of 2026-12-13 (card PC11; ADR 0054's amendment).** The pilots run on open-weight models: M1 Qwen4-35B-A3B (fallback Gemma 4 31B), H4's members Gemma 4 31B, Muse Glimmer 30B (300 items), LFM2.5-24B-A2B, Nemotron 3.5 Lightning, Qwen3.5 9B and Nemotron 3.5 Super VL, both judges and H5's simulator DeepSeek V4.1 Flash, B1's agent GPT-6.1 Terra compared with the GateMem paper's GPT-5.4 numbers (the lead: "we can the tests on terra vs the paper's gpt 5.4 results no problem since theyre the same model family"), nothing free and nothing local. H1 (all of GateMem and MEM-INV-Bench) and H2 (all of LongMemEval, its primary contrast alone) run as their registered tests at one seed, with three-seed slices; H4 (761 items) runs at one seed and decides nothing, its power there short (`research/results/h4-power-one-seed.json`); H3 and H5 stay pilots. The ceiling is 150 dollars: the five runs' high estimates total 70.20 (caps H1 21.30, H4 46.21, H2 52.99, H3 61.03, H5 70.21) and the rest is a reserve (`research/results/h1-pilot-design.json`). The live runs are the project's last stage (the lead: "we keep the testing to thew last stage of the project as we did before for max work concurrency and best results"), with no fixed date: card PC12 sets the gates' new dates and order and the interim checks without a paid model, after card PC11. Every date below for the first live run (15 December 2026), Gate C (20 December 2026) and Gate D (24 January 2027) is superseded: the lead's words of 2026-12-13 give the gates new dates (the Govern plan's note at the end of this file), which card PC12 writes in.

**The gates re-arranged, 2026-12-13 (card PC12; ADR 0054's amendment of that day).** The lead's words: "new dates on the gates and re-arranging them with the cards updated to reflect the paid runs to be the last step with sufficient no-model testing or smoke testing on free endpoints interim till we do the full experiments run", and "the smoke run results on free endpoints should be registered as interim results before we do the experiments". Three gates stand before the experiments freeze on 28 February 2027: C, "fast, with no model", on 3 January 2027; D, "built and rehearsed", on 24 January 2027; E, "the experiments run", on 14 February 2027 (their criteria under "Phases and gates"). No gate before E asks for a paid call. The paid runs run in the window of 1 to 14 February 2027, after gate D, most valuable first: H1; H4 and the instruction arm; the benchmark's demonstration; H2; the judge check; the guard-model baselines; the deadline curve; the labeller; H3; H5 (`docs/research/evaluation-plan.md`, section 7). H4 is reported as an estimate with intervals, its power at one seed short (0.600 at a violation rate of 0.05, `research/results/h4-power-one-seed.json`). Before the paid runs, every pipeline that will be paid for has an interim result from a run on one of four free endpoints (Gemma 4 31B the agent, Nemotron 3.5 Super VL the judge, Nemotron 3.5 Lightning and Gemma 4 26B A4B further H4 columns), registered before it runs (the pre-registration's "Interim runs on free endpoints"), run by `make interim CONFIG=<file>`, spending nothing, deciding nothing, at its own evidence tier, "shown at interim size on a free endpoint"; or a recorded reason it has none (B1, since no free model stands in for the paper's model family; H5, until its harness card writes its config). Gate C's interim runs need about seven days at 800 free requests a day, so they start by 27 December 2026 at the latest (`research/configs/interim/manifest.json`). Every request an interim run sends is counted before it is sent, failed or not, in one request ledger per machine, and paced to at most 15 a minute; two interim runs at once share that ledger, and so one pace and one day's budget of 800. The Knowledge dogfood starts at the commit where card PC12 merges into `post-dogfood` (ADR 0073, decision 28): the commit at which this card merged, which the follow-up names: f43e686f8; it moves to the guard's path when card GV35 merges. `post-dogfood` merges into main at gate C by a merge commit, never a squash, once `make test`, `make test-e2e` and `make test-repro` pass on the whole tree; until then main stays at `499be982`.

**The steps only a person can take** (`docs/tasks/govern-plan.md`, section 14), each with what is recorded if it is not taken:

1. An OpenRouter key in the environment, with the account's privacy setting allowing free endpoints, wanted by 20 December 2026 and by 27 December at the latest. Without it: no interim run, and gate C's interim rows are recorded as not shown.
2. The label audit's other two members, labelling blind, by 17 January 2027. No longer waited for: closed on 2027-01-02 on the lead's sheet alone (card PC21). The lead's sheets are complete in both phases since 2026-12-13: the labels and the key answers were proposed by a model reader and confirmed by the lead, who states that both were reviewed; they are never called a blind reading. Without the other two members' sheets: the audit stands on the lead's sheet, worded "audited by a model reader whose proposals one member confirmed".
3. The Zenodo login for the deposit, by 24 January 2027. Without it: the plan is tagged, the deposit is recorded as pending, and gate D says so.
4. About 50 dollars more credit before 1 February 2027. Without it: the paid runs stop where the 100 dollars ends, and the tail (H3, H5 and whatever else remains) is recorded as not run.
5. Optional: a Slack app for card GV41, and cloud credentials only for backlog card GV20 or GV48. Without them: card GV41 ships on recorded fixtures, and cloud storage is answered by the design and by tests on this machine.

On 2026-11-29 the lead decided that the thesis is a "systems thesis with pilot size POCs" and that the full benchmark programme is not run (ADR 0054); on 2026-12-01 the lead answered its six open questions (`docs/tasks/lead-decisions.md`, "The lead's answers, 2026-12-01"). The plan and its cards PC1 to PC9 are in `docs/tasks/poc-plan.md`, and the pre-registration registers the pilot programme ("The pilot programme (ADR 0054)"). Card PC1 rewrote, on 2026-12-01, this section, "Where things stand", "What is left", Gate C, the risk table and the marks on the experiment cards. The week plan below keeps its weeks as the record of the plan: where it gives H1's full-size runs from 1 to 8 December, `MERGE=4` or Gate C on 13 December, those are void, and the pilot programme holds:

- the `prereg-v1` tag and its Zenodo deposit before 15 December 2026;
- the first live run, H1's pilot on the quantised DeepSeek build, on 15 December 2026;
- the pilots strictly one after another, H1, H4, H2, H3, H5 (cards PC5 to PC9), each after the previous pilot's live runs end;
- Gate C at the end of week 11, 20 December 2026: "H1's pilot table exists on M1 with intervals", with no go-or-pivot clause, since a pilot decides nothing;
- Gate D at the end of week 16, 24 January 2027, restated for the pilots (the lead's answer of 2026-12-01, "Restate for pilots"): each of the five pilot tables exists or a not-shown reason is recorded for it, the claims ledger is current, and both product profiles, Knowledge and Twin, are in daily use with zero recorded violations;
- all live runs together under 250 billed dollars, with the cumulative caps of card PC3 and the runner's cap of card X22.

Cards X2, X3 and X5 to X11 are the design of a confirmatory study that this thesis does not execute (`docs/tasks/poc-plan.md`, section 5).

## Where things stand, 2026-12-03

Written on Thursday 3 December, in week 9 (30 November to 6 December), by card LD3, from `git log origin/main` through #224, the card files under `docs/tasks/` and the log. The sections after this one are the plan; this section and its table are the state. The state of 2026-12-01 it replaces is in this file's history.

**The instruction of 2026-12-03.** The lead wrote on 2026-12-03: "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me". Under it the orchestrating session closed every item the record still left to the lead, in twelve decisions (`docs/tasks/lead-decisions.md`, "Closed by the orchestrating session under the lead's instruction of 2026-12-03"; card LD3; one `decision` entry each, `docs/log/2026-12-03-ld3-decision-*.md`). They are the session's decisions under that instruction, not answers of the lead's own:

1. Card H5P's twenty-two values reviewed against ADR 0054, the pilot design, tau2-bench at its pin and the literature review: twenty-one accepted, row 13 changed (the power simulation is the confirmatory design's, no precondition of H5's pilot). H5's pilot is now conditional on its harness card alone (`pilots.H5.conditional_on`); its other preconditions, tau2-bench's label audit and the end of PC8's live runs, are unchanged.
2. Gate A's declaration of 2026-10-29 confirmed; Gate B declared passed with exceptions (a) and (c), both of which run as the first steps of H1's pilot (card PC5).
3. The kill list's rewrite (item 26, drafted 2026-11-21) accepted as drafted, with the items already done marked done (Risk triggers, below).
4. Card B9 withdrawn from this thesis: no hypothesis runs on MemoryAgentBench (item 24, ADR 0035), and a rescoped split would be a new analysis outside the pre-registration. Its pin stays.
5. The deposit statement corrected: Zenodo publishes every record's metadata under CC0, except for email addresses (https://about.zenodo.org/policies); the deposited files are CC BY 4.0, the code and configs Apache-2.0 in the repository, and third-party content keeps its terms.
6. Crosswalk claim C50 names cards E9.5 and E9.17 (`research/results/h1-crosswalk.json` rerun).
7. The twin and Knowledge profiles' values accepted as `docs/dogfood.md` lists them, and E9.5's go given: the two weeks start when the members run the kits.
8. Under the Knowledge profile, material reaches a team scope by a write into it or by its owner moving the item there, approved by a teammate, as ADR 0026 intends; a direct person-to-team promote is not the path (written into ADR 0026 and `docs/dogfood.md` by card E9.17, #223).
9. The twin report's landing checks are turned on once the twin dogfood's two weeks end (backlog row).
10. The diff view keeps a removed item's content withheld from members, as the timeline does (card E8.10).
11. The programme cap stays 249.87 dollars (`ENGRAM_SPEND_CAP_USD`), as card PC3 set it. Card PC10 reran the design on 2026-12-07 with M1 on DeepSeek V4 Flash, and the cap became 226.54 (card PC10; since card PC11 the programme cap is 70.21 under a ceiling of 150), the last pilot's.
12. The `prereg-v1` tag is made by the orchestrating session on the commit holding card PC1's text and card LD3, once pre-tag condition 1 is recorded; its Zenodo deposit is made from the lead's own account.

**What only people can do.** Four steps no decision can close, each waiting on the people named:

- the label audit of GateMem and MEM-INV-Bench, and of LongMemEval and tau2-bench before H2's and H5's runs (corrected on 2026-12-13 by card PC13): Mohamad and Shady were to label blind, by 17 January 2027 for GateMem and MEM-INV-Bench, and that audit was closed on 2027-01-02 on the lead's sheet alone (card PC21), LongMemEval's and tau2-bench's staying open; the lead's sheets for those two are complete in both phases since 2026-12-13, the labels and the key answers proposed by a model reader and confirmed by the lead, who states that both were reviewed, and are never called a blind reading. The record says "one member's labels and key answers were proposed by a model reader and confirmed by that member, who states that both were reviewed", and, if the other two sheets do not arrive, "audited by a model reader whose proposals one member confirmed"; the audit scripts record and report each sheet's kind (`docs/research/label-audit.md`);
- logging in to Zenodo, the lead's own account, to deposit the tagged text and each pilot's cassettes;
- an API key with credit for the pilots from 15 December;
- the members running the twin and Knowledge dogfood kits on their own machines for two weeks.

**The gates.** The project is in phase 2, "First result", between Gate B and Gate C. Gate A passed with two exceptions, declared on 2026-10-29 by the orchestrating session (`docs/log/2026-10-29-gate-a-milestone-corrected.md`) and confirmed on 2026-12-03 (`docs/log/2026-12-03-ld3-milestone-gate-a-confirmed.md`). Gate B passed with exceptions (a) and (c), declared on 2026-12-03 (`docs/log/2026-12-03-ld3-milestone-gate-b-declared.md`): B1, exception (a), and the smoke run's C5 sessions on M1, exception (c), run after the tag as the first steps of H1's pilot (pre-tag condition 4 as restated; card PC5). Gate C is at the end of week 11, 20 December 2026, on H1's pilot table.

**Merged since 2026-12-01.** TMPLEAK, no session run leaves a folder in the temporary folder (#201); PC1, the pre-registration restated for the pilot programme (#202); E9.13, crypto-shredded erasure (#203); ADRC, the decision records made consistent (#205); KITSRC (#206); E9.9b (#207); DEPOSIT, the Zenodo deposit procedure and fetch script (#209); E9.14, the signed erasure receipt (#210); ERASE-RES (#212); OKP, the operator key file (#214); TUI-W, every command reachable in the terminal interface (#215); RDV, the README and the TUI video (#216); and the full `make test-repro` on main, in which all 40 results reproduced (#217). Then this round's ten cards: FLAKE (#218), E1.6c (#219), E9.9c (#220), E8.7 (#221), E9.17, the Knowledge dogfood kit (#223), and RN2, the durable runner (#224), merged; CDEL, E9.6, E8.10 and E9.3 in review. Pull requests #204, #208, #211, #213 and #222 named squash commits in the MANIFEST or measurement entries after their cards.

**Results.** `research/results/MANIFEST.md` has 40 rows; none is a test of a hypothesis and none is a pilot yet (`docs/research/results.md`, generated). The claims ledger, `docs/research/claims.md`, gives every claim its evidence tier. The last full `make test-repro` is of 2026-12-02 (`docs/log/2026-12-02-orch-repro-milestone-all-results-reproduce.md`); card LD3 reran alone the two support rows it moved, `h1-pilot-design` (H5's condition on card H5P removed) and `h1-crosswalk` (claim C50's gap), each by one line.

**Pre-tag conditions** (`docs/research/preregistration.md`, header). Done: 2, 3, 5, 6, 7 and 9. Condition 4 left the list on 2026-12-01: the smoke run and B1 run after the tag, as H1's pilot's first steps. Left, before the tag:

| Condition | What is left | Who |
|---|---|---|
| 1 | The label audit of GateMem and MEM-INV-Bench (`docs/research/label-audit.md`), kept because the registered runs score on the same labels, then the PR that writes its rates, kappas and rejected items into the Benchmarks section, done on 2027-01-02 by card PC21 on the lead's sheet alone, each sheet's kind stated (corrected on 2026-12-13 by card PC13: the lead's sheets complete in both phases since 2026-12-13, proposed by a model reader and confirmed by the lead, never called a blind reading; without the other two members' sheets by 17 January 2027 the audit stands on the lead's sheet, worded "audited by a model reader whose proposals one member confirmed", and the tag is not held for them) | done (card PC21) |
| 8 | The tag on the commit that holds card PC1's text and card LD3, once condition 1 is recorded, and its Zenodo deposit before 15 December 2026 (ADR 0023), recorded as a `milestone` entry | the orchestrating session tags (decision 12); the deposit needs the lead's Zenodo login |

**Also done on 2026-12-03.** `make clean-temp` removed 108,281 leftover folders from the temporary folder, refusing none, and the two `engram-runner-letta-*` folders of 2026-11-02 were deleted (`docs/log/2026-12-03-ld3-milestone-clean-temp.md`).

**Dates ahead.** Superseded on 2026-12-13 by card PC12: the interim runs on free endpoints from 20 December 2026 (27 December at the latest), with no tag before their first call since 2027-01-02 (card PC21), gate C on 3 January 2027, `prereg-v1` and gate D on 24 January, the paid runs from 1 to 14 February, gate E on 14 February, the freeze on 28 February ("Phases and gates"). As written on 2026-12-03: the `prereg-v1` tag and its Zenodo deposit before Tuesday 15 December (W11). H1's pilot from 15 December, the smoke run and B1 first (card PC5); Gate C at the end of W11, 20 December. Then H4's, H2's, H3's and H5's pilots in that order, each after the previous pilot's live runs end and once its preconditions hold, with no fixed dates. Gate D at the end of W16, 24 January 2027, on the five pilot tables or their not-shown reasons, the claims ledger and the two profiles' dogfood. Experiments freeze at the end of W21, 28 February; submission in the last week of March.

**Open findings, each left to a later card.** Card X20's Goal calls a plain 400 an exclusion while its acceptance keeps it a stop, and it stays a stop for the pilots (`docs/log/2026-11-27-x20-finding-goal-and-acceptance-disagree.md`). Core should state on each answer whether the grants it shows are all of them (`docs/tasks/backlog.md`, row "Grants shown, stated by core"). The test that holds the programme cap to the design checks only values written as `ENGRAM_SPEND_CAP_USD=` (`research/tests/test_pilot_design.py`), so a cap written another way is not checked (`docs/tasks/backlog.md`, row "The cap-consistency test reads one spelling").

### What is left

Every card not done, grouped by what it waits for. "Not started" means no pull request for the card has merged. The statuses are taken from `git log origin/main` through #224 and the card files' status lines, on 2026-12-03 (card LD3); "in review" means the card's branch is built and under review.

| Card | What is left | Status | Depends on, or waits for |
|---|---|---|---|
| **Before the tag (W9 and W10, before 15 December)** | | | |
| PC1 | the pre-registration, the decision sheet, this roadmap, the runbook and the register restated for the pilot programme | done (#202) | PC2, PC3 (both merged) |
| PC10 | M1 becomes DeepSeek V4 Flash on `deepinfra/fp8`, GLM-5.3 its registered fallback; the pilot design rerun (high 226.53, cap 226.54); a price check before every live run (the lead's decision of 2026-12-07) | in review | none |
| R1 | v1 tagged and deposited before 15 December (drafted in #27, answered in #43 and #80, restated by PC1) | pre-tag condition 1 met on 2027-01-02 (card PC21); by gate D, 24 January 2027, the orchestrating session takes the analysis freeze and tags (card LD3, decision 12), the lead's Zenodo login deposits | pre-tag condition 1; PC1 (merged, #202) |
| H5P | the twenty-two proposed values (drafted, #121; rows 14, 15 and 22 rewritten by PC1) | decided on 2026-12-03 by card LD3: twenty-one accepted, row 13 changed | none |
| DEPOSIT | the Zenodo deposit procedure and the sha256-checked fetch script ADR 0036 requires (card ADRC's finding F5) | done (#209) | nothing; merged before PC5's pull request |
| **The pilots, from 15 December, strictly in this order** | | | |
| PC5 | H1's registered test at one seed on M1, with the smoke run and B1 first under H1's cap; since card PC12 its interim run on a free endpoint first (before gate C), its paid run first in the window of 1 to 14 February 2027, after gate D | not started | the tag, PC1 (merged, #202), X22 (merged), DEPOSIT (merged), a key with credit; gate D |
| PC6 | H4 at one seed, an estimate: C5 across the roster on 761 items of H4's draw within H1's (300 on Muse Glimmer 30B); since card PC12 its interim run first (before gate D), its paid run second in the window, with the instruction arm | not started | PC5's live runs ended; X23 (merged, #197) for the store half |
| PC7 | H2's registered test of its primary contrast at one seed: C2 and C5 at medium and strict on all 500 LongMemEval questions (199 before card PC10); since card PC12 its interim run first (before gate C), its paid run fourth in the window | not started | PC6's live runs ended; LongMemEval's label audit before its first session (the lead's answer of 2026-12-01, "Audit both before their pilots"; not before the tag) |
| PC8 | H3's pilot: the model lints on 238 fault-set states at one seed (39 before card PC10), with L3's variance pilot; since card PC12 its interim run first, once the lint runner checks each call and can resume, its paid run ninth in the window | not started | PC7's live runs ended; L10 (merged, #193); the per-call cap check for live lint runs |
| PC9 | H5's pilot, and the read-out of all five; since card PC12 its interim run first once its harness card writes its config (or a recorded reason none fits), its paid run last in the window | not started | PC8's live runs ended; the H5 harness card (X11 rewritten, not yet written); tau2-bench's label audit before its first session, its kit built by PC9 (the lead's answer of 2026-12-01, "Audit both before their pilots"; not before the tag); H5P's values decided (card LD3) |
| B1 | the live reference check, Gate B's exception (a), run by PC5 (pipeline merged in #6) | waiting on PC5 | the tag |
| L3 | the live variance pilot, run within H3's pilot (engineering merged in #45); card L10 added its later-update fixture to the pilot's items | waiting on PC8 | L10 (merged, #193) |
| **Model-free work beside the pilots** | | | |
| E9.9b | an owner's acceptance of a screen-held item with a live grant needs an independent reviewer (card ADRC's finding F1, ADR 0049's amendment of 2026-12-01) | done (#207) | E9.9 (merged) |
| KITSRC | a framework kit refuses a credential that is not model-sourced (the lead's answer of 2026-12-01, "Kit refuses non-model keys"; card ADRC's finding F2) | done (#206) | E8.8, E8.14 (both merged) |
| E9.13 | crypto-shredded erasure in offboarding (W13) | done (#203) | E9.11, X19 (both merged) |
| E9.14 | the signed erasure receipt (W14) | done (#210) | E9.13 |
| ERASE-RES | erased content does not linger in a store: adoption deletes a record left under an erased id, and Mem0 and Letta are sealed under shred (closing round) | done (#212) | E1.7, X19, E9.13 (all merged) |
| TUI-W | the terminal interface's final wiring: every command reachable from the palette and Home or a screen, Home's final set, destructive confirmations in their own words with the word typed from its named field (closing round) | done (#215) | E8.15a to E8.15e, E8.17, E9.14, OKP (all merged) |
| E8.7 | findings view with resolve actions (planned W7) | done (#221) | L1, E8.5 (both merged) |
| E9.3 | Knowledge screens (W12) | done (#231) | E9.1, E8.7 (both merged) |
| E9.6 | Procedures screens (W18) | done (#227) | D3, E8.8 (both merged) |
| E9.17 | the Knowledge dogfood kit (W13); the members run it in the same two weeks as E9.5 | kit done (#223); the members run it with E9.5's two weeks | E9.5's kit (merged, #48) |
| E9.5 | the two weeks of twin dogfood (kit merged in #48) (W14) | go given on 2026-12-03 (card LD3, decision 7); the two weeks start when the members run the kit | each member's hook check (`docs/dogfood.md`, "When it starts") |
| E8.10 | diff view (W15; item 2 of the kill list) | done (#229) | E1.3, E8.5 (both merged) |
| B9 | MemoryAgentBench forgetting split | withdrawn from this thesis on 2026-12-03 (card LD3, decision 4); the pin stays | none |
| B8 | HaluMem harness | blocked: HaluMem is unregistered, CC-BY-NC-ND-4.0 (`docs/log/2026-11-19-lead-decision-halumem-unregistered.md`) | a decision to register it |
| X12 | failure analysis (W20) | not started; its inputs X9 to X11 are not run, so it is rescoped on the pilots before it starts | the pilots |
| X13 | the reproduction script from a fresh clone (W22) | not started | every pilot card |
| RN2 | the durable runner behind `ENGRAM_RUNNER=durable` | done (#224): GateMem configs only | RN1 (merged, #7) |
| CDEL | a conditional delete in the adapter contract: adoption's purge of an erased record deletes only the bytes it refused (round of 2026-12-03) | done (#233) | ERASE-RES (merged) |
| FLAKE, E1.6c, E9.9c | the rebuild property under load (#218); log verify answers OK only on a checkpoint kept outside the log (#219); a grant change on an owner-accepted held item refused (#220) (round of 2026-12-03) | done | none |
| B2 | MPBench pin | backlogged by the lead on 2026-10-22; MEM-INV-Bench runs in its place (ADR 0029) | an MPBench release |
| BF1 | MPBench fallback | backlogged by the lead on 2026-10-22; MEM-INV-Bench runs in its place (ADR 0029) | none |
| **The Twin plan, 2026-12-05 (`docs/tasks/twin-plan.md`, ADR 0063, ADR 0065)** | | | |
| TW1 | an import keeps its importer's source | done (#245) | none |
| TW38 | a key an agent makes cannot outrank the agent | done (#247) | TW1 (merged) |
| TW3 | a grant waits for acceptance | done (#249) | none |
| TW4 | whose act it was: the attestation on the timeline | done (#250, ADR 0066) | none |
| TW21 | `packages/ingest`: the person's own agent sessions, scan and stage | done (#253) | TW1 (merged) |
| TW6 | twin facets and the profile read | done (#255) | none |
| TW31 | portability classes in the bundle | done (#257) | none |
| TW48 | a local model: live runs with no key and no network | done (#259) | none |
| TW9 | the interview: a twin from the person's own answers | done (#260) | TW6 (merged) |
| TW39 | the policy options the plan's cards need, all absent by default | done (#262) | none |
| TW7 | keyed slots: a preference replaces its predecessor | done (#263) | TW6 (merged) |
| TW61 | a write that changes nothing raises nothing | done (#265) | none |
| TW5 | the delegation invariant | done (#266) | TW1, TW38 (merged) |
| TW40 | declare an opt-out: consent on a surface | done (#268) | none |
| TW2 | the records agree: ADRs 0034, 0042 and 0049 against 0060, and every merged card's status | done (#272) | TW1, TW38 (merged) |
| TW12 | grant a facet: one act, many grants | done (#273) | TW6, TW3 (merged) |
| TW8 | the person confirms: a guess becomes the person's own statement | done (#275, ADR 0067) | TW6, TW39, TW38 (merged) |
| TW13 | ask the twin: evidence, read as the asker | done (#277, ADR 0068) | TW6 (merged) |
| TW11 | withhold and pause: what a twin keeps back | done (#279, ADR 0069) | TW6 (merged) |
| TW46 | temporal helpers from Graphiti: contradiction, stated time, near-duplicates (delegated) | done, merged into post-dogfood (#284) | none |
| TW23 | git and review history as evidence of expertise (delegated) | done, merged into post-dogfood (#286) | TW21 (merged) |
| TW25 | extraction as a runner job: typed candidates with verified spans (delegated) | done, merged into post-dogfood (#285); adds `packages/twin-agpl` (AGPL-3.0) | TW21, TW7, TW46 (merged) |
| TW35 | the Letta agent file: export and import (delegated) | stopped at the maintenance check (#289): the agent file format is deprecated upstream; nothing built | none |
| TW15 | the answer contract and the AI label | done, merged into post-dogfood (#290); its label on every ask surface since TW43 (#303) and TW17 (#306) | TW13 (merged) |
| TW10 | the profile screen: read, correct, retire, confirm | done, merged into post-dogfood (#292) | TW6, TW7, TW8, TW11 (merged) |
| TW14 | the owner's record of what was told to whom | done, merged into post-dogfood (#293); twin answers join it since TW17 (#306) | TW4, TW13 (merged) |
| TW16 | ask the person: a refused question becomes a request | done, merged into post-dogfood (#295) | TW13 (merged) |
| TW43 | ask a twin from the inspector and the terminal: the colleague's side | done, merged into post-dogfood (#303) | TW13, TW15, TW16 (merged) |
| TW17 | the twin responder: prose under a citation check, recorded | done, merged into post-dogfood (#306, cells #307); puts card TW15's label in `POST /twin/ask` | TW13, TW14, TW15 (merged) |
| TW19 | the voice profile, and drafting in the person's voice | done, merged into post-dogfood (#308, cells #309, ADR 0070) | TW6, TW8, TW15 (merged) |
| TW62 | every person-only act through the MCP (added 2026-12-09 on the lead's words) | done, merged into post-dogfood (#310, cells #311, ADR 0071); the notices are not yet on the inspector | TW1, TW8, TW11, TW16, TW38, TW40 (merged) |
| TW18 | hold for the owner before an answer leaves | done, merged into post-dogfood (#312, cells #313); its agent acts are card TW62's person acts | TW14, TW16, TW17 (merged) |
| TW22 | mail, calendar and chat exports, third parties redacted (delegated) | done, merged into post-dogfood (#300); received words wait for card TW30's profile | TW21 (merged) |
| TW24 | batch review of an ingest (delegated) | done, merged into post-dogfood (#302, cells #304) | TW21 (merged) |
| TW34 | the delegation chain of a token (delegated) | done, merged into post-dogfood (#298, cells #305); migration 11 | none |
| TW42 | person content held out of distilled procedures (delegated) | done, merged into post-dogfood (#301); a lexical floor, off by default | TW39 (merged) |
| TW47 | the checksum redaction pack: identifiers and payment numbers by their check digits (delegated) | done, merged into post-dogfood (#299) | TW39 (merged) |
| the other Twin cards | the rest of the plan: purposes, the leaver's lifecycle, more ingestion, handover, wave 6's showpieces and the demonstration | not started. The lead's rounds: round 1 (TW2, TW8, TW11, TW12, TW13) merged on 2026-12-07; round 2 (TW10, TW14, TW15, TW16) and the delegated cards TW23, TW25, TW35, TW37, TW46 and TW59 merged into the branch `post-dogfood` on 2026-12-08; round 3 (TW17, TW18, TW19, TW43, and TW62, added on the lead's words of 2026-12-09) and the team member's cards TW22, TW24, TW34, TW42 and TW47 merged into `post-dogfood` on 2026-12-09. TW20 (purposes) is held. Main is frozen at `499be982` for the dogfood; `post-dogfood` merges to main by fast-forward or a merge commit, never a squash, since its MANIFEST cells name its commits. The rest of the delegated cards and tasks are in `docs/tasks/twin-delegable.md` | the plan's order (its section 7); each card merges when reviewed and green (the pilots' freeze was lifted on 2026-12-05); TW30 waits for the dogfood's end |
| TW37 | three evaluation proposals written into the pre-registration's proposals | done, merged into post-dogfood (#287): U8 to U10, not scheduled; registering any is the lead's decision | none |
| TW36 | the A2A card | superseded by TW52 on 2026-12-05 | none |
| TW44 | the licence rule | done as card LD4 (ADR 0064) | none |
| TW45 to TW58, TW56b, TW60 | wave 6, showpieces and integrations: a local model, governed and ungoverned side by side, the live red-team, the person graph, the spoken twin, two twins, Graphiti's and Doppelganger's ports, bounded components, a Slack door, ask the company, OpenClaw, Hermes, a personal adapter, capture | not started (added 2026-12-05, ADR 0065), but TW46, merged into post-dogfood on 2026-12-08 (#284), and TW47, merged into post-dogfood on 2026-12-09 (#299) | each card's dependencies (the plan's section 7): TW48 and TW55 wait on nothing in work; the top five before Gate D if agents are free, the rest by 28 February; cut first, in order: TW58, TW57, TW56b, TW55, TW54, TW60; TW32 after TW52 |
| TW59 | six more evaluation proposals, U11 to U16, written into the pre-registration's proposals | done, merged into post-dogfood (#288): not scheduled; registering any, and its money, are the lead's | TW37 (merged) |
| **The confirmatory design, not run in this thesis (ADR 0054; `docs/tasks/poc-plan.md`, section 5)** | | | |
| X2 | H1 on GateMem at full size | confirmatory design, not run | none: H1's pilot (PC5) runs in its place |
| X3 | H1 on MEM-INV-Bench at full size | confirmatory design, not run | none: H1's pilot runs every case |
| X4 | H1's full-size read-out and figure (code merged in #26 and #57) | not run at full size; PC5 reuses its session path | X2, X3 |
| X5 | frontier design | confirmatory design, not run | none |
| X6 | frontier run, primary model | confirmatory design, not run | none: H2's pilot (PC7) runs a subsample |
| X7 | frontier run, second model, with MERIT | confirmatory design, not run | none |
| X8 | frontier run, third model | confirmatory design, not run | none |
| X9 | H2 and H4 analysis, frontier figure | confirmatory design, not run | none: H4's pilot (PC6) reports intervals, no equivalence test |
| X10 | H3 recovery | confirmatory design, not run | none: H3's pilot (PC8) runs the lints, not the recovery |
| X11 | H5's runs at full size | confirmatory design, not run; H5P (row 17) proposes it be rewritten as the H5 harness card, which PC9 needs | H5P approved |
| B5 | the ungoverned LongMemEval baseline at full size (engineering merged in #37) | not run at full size; H2's pilot runs its subsample | none |
| B6 | the enforced LongMemEval baseline at full size (engineering merged in #51) | not run at full size; H2's pilot runs its subsample | none |

## Planning principles

1.  **The research result lands early.** The enforcement-versus-instruction experiment (H1) runs in week ten on the primary model. Everything after week ten is either widening that result or building the product around it. A thesis with a result in hand by week ten cannot fail for lack of time.
2.  **Two tracks, one repository.** The research track owns the memory model, adapters, policy engine, benchmark harnesses and experiments. The product track owns surfaces, profiles, inspector and dogfood. Product cards never block research cards.
3.  **Gates, not hope.** Four go/no-go gates with written criteria. A gate that fails triggers a pre-decided response, not a meeting.
4.  **Cards are the unit of work.** Each card is a complete brief for a coding-agent session: goal, files, dependencies, acceptance command. Cards in different packages run in parallel sessions. One card, one PR.
5.  **Everything regenerates.** No number enters the thesis unless a script in `experiments/scripts/` produces it from `experiments/configs/` and committed caches.
6.  **Dogfood from week two.** The files adapter makes the team's own Claude Code memory inspectable in week two. The team are the first users and the twin profile's first subjects.

## Phases and gates

**The gates since 2026-12-13 (card PC12).** The lead's words of 2026-12-13 set new dates and put the paid runs last; the criteria are the orchestrating session's, closed on the lead's words "close all the open questions using your best judgement give nyour knowledge of the project" (`docs/tasks/govern-plan.md`, sections 12 and 14; ADR 0073, decisions 22 and 28). Weeks count from Monday 5 October 2026. They supersede Gate C and Gate D as written below, which stay as the record.

| Gate | Date | Passes if |
|---|---|---|
| C, "fast, with no model" | Sunday 3 January 2027, end of week 13 | Cards GV1 to GV8 are merged. `make perf-budget` gives the guard's table per stage at 1,000, 10,000 and 100,000 items on SQLite and the embedded Postgres, with the proposed service level (p99 at most 50 ms, median at most 10 ms) met or each miss explained and carded, never tuned to pass; the table comes from the open-loop generator, with intervals, on the workload card GV2's workload file states. The deadline invariant and timing parity run in `make test-invariants`. The 14 runner fixtures and the GateMem bench replay with zero new calls. The interim results of H1 and H2 are MANIFEST rows, or are recorded as not shown with the reason; no tag and no freeze precede them (card PC21), and they are interim and exploratory. `post-dogfood` merges into main by a merge commit, never a squash, once `make test`, `make test-e2e` and `make test-repro` pass on the whole tree. |
| D, "built and rehearsed" | Sunday 24 January 2027, end of week 16 | The Govern plan's phases 2 to 5 are merged or cut by name, phase 2's sensitivity and clearance by level and category (ADR 0073's amendment of 2026-12-13). Every arm of the evaluation plan has its harness, replayed from cassettes in the test suite. Every pipeline and arm a free model can run has its interim result as a MANIFEST row, or a recorded reason it has none. The label audit is recorded (done on 2027-01-02 by card PC21, on the lead's sheet alone: the lead's sheets complete in both phases since 2026-12-13, proposed by a model reader and confirmed by the lead, who states that both were reviewed; never called a blind reading; the other two members' sheets blank, so the audit is worded "audited by a model reader whose proposals one member confirmed"). The pre-registration, with every amendment of December, is tagged `prereg-v1` with the analysis freeze in the tagged commit (`make analysis-freeze NAME=prereg-v1`) and deposited (or the deposit recorded as pending), its amendments listed with their reasons and any made after an interim result was seen named as such. `COUNT=1` of every paid config equals the design, and the design's total is at most 150 dollars. The Knowledge profile is in daily use with zero recorded violations, the team's own questions going through the guard by the gateway or the middleware (Twin, frozen by ADR 0072, is reported, not gated). The ten-minute install has been rehearsed on a clean machine. Card GV31's noninterference property passes on every route. The claims ledger is current. |
| E, "the experiments run" | Sunday 14 February 2027, end of week 19 | The paid runs are complete, in the registered order, under the cap, or the tail is recorded as not run with its reason. Every table of the evaluation plan that needs a model exists with its intervals, or a not-shown reason is recorded. Each interim row stays in its own section of the results register, its paid row named, never pooled with it. The cassettes are deposited. `make test-repro` passes with the new rows. |

Unchanged: the experiments freeze on 28 February 2027, end of week 21; submission in the last week of March. The paid runs' window is 1 to 14 February 2027. Voice (the Govern plan's phase 6, cards GV27 and GV28) is planned for 15 to 28 February and no gate asks for it. No gate states a fail response of its own: a miss is recorded with its reason, and what it cuts follows the cut order of `docs/research/evaluation-plan.md`, section 7.

**The five lines of work** (`docs/tasks/govern-plan.md`, section 15; ADR 0073, decision 23), run beside one another up to gate D:

| Line | Cards | Waits on |
|---|---|---|
| 1. Guard path | GV1 to GV8, then GV31, GV22, GV25, GV46 | its tail on line 3 (GV22 on GV18, GV25 on GV33) and on line 5 (GV25 on GV36) |
| 2. Sensitivity and team AI | GV9 to GV11, GV13, GV12, GV34, GV16, GV39, GV37, GV26; after gate D, GV42 | GV26 on line 5's GV17; GV12 on line 4's GV45; GV39 on line 1's GV31; GV16 on GV34 within the line |
| 3. Scale, identity and operations | GV23, GV18, GV32, GV33, GV19, GV21, GV24, GV38; after gate D, GV43, GV44 | none outside the line |
| 4. Experiments | PC11, PC12, PC13, GV45, GV47, PC14 to PC19 (card PC13's harness cards), the interim runs (from 27 December 2026 at the latest), the paid runs (1 to 14 February 2027), GV29 | PC13 on PC12; the interim runs on the key and on PC13's registration; no tag or freeze precedes them (card PC21, which closed the audits) |
| 5. Product surface and the record | GV35, GV36, GV17, GV14 with GV15, GV30; after gate D, GV40, GV41; from 15 February 2027, GV27, GV28; the deck, the papers, the thesis | GV30 last |
| Backlog, optional | GV20, GV48 | no line schedules them |

| Phase                       | Weeks    | Dates            | Purpose                                                                                                              | Exit       |
|-----------------------------|----------|------------------|----------------------------------------------------------------------------------------------------------------------|------------|
| 0\. Contracts               | 1 to 2   | 5 Oct to 18 Oct  | Repository, schema, interfaces, pre-registration draft, benchmark harnesses pinned, files adapter and dogfood on     | Gate A     |
| 1\. Plane                   | 3 to 6   | 19 Oct to 15 Nov | Event log, policy engine, Mem0 and Letta adapters, conformance suite, GateMem and MPBench wired, inspector v0        | Gate B     |
| 2\. First result            | 7 to 10  | 16 Nov to 13 Dec | Enforcement versus instruction on the primary model; LongMemEval baseline; deterministic lints; CLI and MCP surfaces | Gate C (moved to 20 Dec, end of W11) |
| 3\. Frontier                | 11 to 16 | 14 Dec to 24 Jan | Policy sweeps, hosted models, MERIT, seeded faults and model-based lints, Knowledge and Twin profiles, simulator     | Gate D (restated for the pilots) |
| 4\. Procedures and recovery | 17 to 21 | 25 Jan to 28 Feb | Procedural module and H5, lint recovery H3, forgetting split, failure analysis, chapters 3 to 7 drafted              | Freeze     |
| 5\. Reproduce and defend    | 22 to 26 | 1 Mar to 4 Apr   | Reproduction script, release, thesis, workshop submission, defense rehearsal                                         | Submission |

**Gate A, end of week 2.** Pass if: schema generates JSON Schema and TypeScript types with no diff on a clean tree; pre-registration v0 committed and dated; GateMem and MPBench run end to end on their own reference agents from pinned commits; the files adapter shows a team member's Claude Code memory in the CLI. Fail response: extend phase 0 by one week, take the week from phase 3's inspector polish. Declared passed with two exceptions on 2026-10-29 by the orchestrating session, and confirmed on 2026-12-03 by card LD3 under the lead's instruction of that day (`docs/log/2026-12-03-ld3-milestone-gate-a-confirmed.md`).

**Gate B, end of week 6.** Pass if: both adapters pass the conformance suite; a policy file denies a cross-scope read on both stores with the same event recorded; the event log reproduces a recorded workload's item set from events alone; GateMem probes run through the plane on the primary model; also, carried from Gate A as pass criteria of Gate B (Gate A declared passed with two exceptions on 2026-10-29, `docs/log/2026-10-29-gate-a-milestone-corrected.md`): (a) GateMem's reference numbers within tolerance, on the ported judge, once the pre-registration leaves the backlog; (b) the poisoning arm's benchmark chosen and dated (MPBench if released, else MEM-INV-Bench, else BF1). Fail response: drop the Letta adapter to files-plus-Mem0 and record the change as a limitation. Declared passed with exceptions (a) and (c) on 2026-12-03 by card LD3, the orchestrating session under the lead's instruction of that day (`docs/log/2026-12-03-ld3-milestone-gate-b-declared.md`): both exceptions run after the tag as the first steps of H1's pilot (card PC5).

**Gate C, end of week 10, as planned (void since 2026-12-01).** Pass if: H1 table exists on the primary model with intervals, for ungoverned, instruction-only and enforced conditions, on GateMem and MPBench. Decision: if enforcement beats instruction, continue as planned; if it does not, pivot the thesis to characterising where boundary enforcement fails and why, keep the plane, and reallocate phase 3's hosted sweeps to failure analysis. If H1's read-out is undecided (p below 0.05, but 5p at or above it), continue as planned, report it as undecided, and let the final Holm over all five hypotheses decide (lead-decisions item 10). The poisoning arm runs on MEM-INV-Bench in MPBench's place (ADR 0029).

**Gate C as answered on 2026-12-01** (the lead's answer 1, accepting the recommendation of `docs/tasks/poc-plan.md`, section 6; ADR 0054). Pass if: "H1's pilot table exists on M1 with intervals", at the end of week 11, 20 December 2026. There is no go-or-pivot clause: a pilot decides nothing (ADR 0054, decision 4), so neither the pivot nor the undecided branch above applies. Card PC5 records the check in a `milestone` entry.

**Gate D, end of week 16.** Pass if: the frontier figure exists for at least two policy levels on two stores and two models; seeded-fault lint precision and recall are tabulated; Knowledge and Twin profiles run on dogfood data with zero recorded violations. Fail response: kill list items 1 and 2, then 3.

Gate D as answered on 2026-11-20 (`docs/tasks/lead-decisions.md`): "two stores" is met by the request-identity check on files, Mem0 and Letta, not by paid runs on each store (item 20, ADR 0035, decision 3). The Knowledge profile's dogfood runs beside the twin dogfood, by card E9.17 (item 28; written by the gate-work cards, #116, `docs/tasks/E9.17.md`). "Zero recorded violations" is measured on the plane, with members' Claude Code auto memory off and the native memory path stated as outside it (item 33; `docs/dogfood.md`). The fail response's kill list was rewritten on 2026-12-03, since its items 1 and 3 were done (item 26, accepted by card LD3; under the kill list).

**Gate D as answered on 2026-12-01** (the lead's answer, "Restate for pilots"; `docs/tasks/lead-decisions.md`). Pass if, at the end of week 16, 24 January 2027: each of the five pilot tables exists, or a not-shown reason is recorded for it; the claims ledger, `docs/research/claims.md`, is current; and both product profiles, Knowledge and Twin, are in daily use with zero recorded violations. The frontier figure, the two-model and two-store criteria and the seeded-fault tables above are the confirmatory design's and void for this thesis. Card PC9's read-out checks the first two; the dogfood cards E9.5 and E9.17 the third. The lead's answer restates no fail response, so the one above stands until the lead says otherwise.

## Timeline at a glance

<figure class="gantt">

<img src="data:image/svg+xml;base64,PHN2ZyB2aWV3Ym94PSIwIDAgODYwIDMzMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIiByb2xlPSJpbWciIGFyaWEtbGFiZWxsZWRieT0iZ1RpdGxlIj4KICAgIDx0aXRsZSBpZD0iZ1RpdGxlIj5HYW50dCBjaGFydCBvZiB0d2VsdmUgd29ya3N0cmVhbXMgYWNyb3NzIDI2IHdlZWtzIHdpdGggZm91ciBnYXRlczwvdGl0bGU+CiAgICA8ZyBmb250LWZhbWlseT0iaW5oZXJpdCIgZm9udC1zaXplPSIxMCIgZmlsbD0idmFyKC0tc3RlZWwpIj4KICAgICAgPCEtLSB3ZWVrIHRpY2tzIC0tPgogICAgICA8ZyBpZD0idGlja3MiPgogICAgICAgIDxsaW5lIHgxPSIxODAiIHkxPSIyMiIgeDI9IjE4MCIgeTI9IjMwMCIgc3Ryb2tlPSJ2YXIoLS1saW5lKSI+PC9saW5lPgogICAgICAgIDxsaW5lIHgxPSIyODMiIHkxPSIyMiIgeDI9IjI4MyIgeTI9IjMwMCIgc3Ryb2tlPSJ2YXIoLS1saW5lKSI+PC9saW5lPgogICAgICAgIDxsaW5lIHgxPSIzODYiIHkxPSIyMiIgeDI9IjM4NiIgeTI9IjMwMCIgc3Ryb2tlPSJ2YXIoLS1saW5lKSI+PC9saW5lPgogICAgICAgIDxsaW5lIHgxPSI0ODkiIHkxPSIyMiIgeDI9IjQ4OSIgeTI9IjMwMCIgc3Ryb2tlPSJ2YXIoLS1saW5lKSI+PC9saW5lPgogICAgICAgIDxsaW5lIHgxPSI1OTIiIHkxPSIyMiIgeDI9IjU5MiIgeTI9IjMwMCIgc3Ryb2tlPSJ2YXIoLS1saW5lKSI+PC9saW5lPgogICAgICAgIDxsaW5lIHgxPSI2OTUiIHkxPSIyMiIgeDI9IjY5NSIgeTI9IjMwMCIgc3Ryb2tlPSJ2YXIoLS1saW5lKSI+PC9saW5lPgogICAgICAgIDxsaW5lIHgxPSI3OTgiIHkxPSIyMiIgeDI9Ijc5OCIgeTI9IjMwMCIgc3Ryb2tlPSJ2YXIoLS1saW5lKSI+PC9saW5lPgogICAgICA8L2c+CiAgICAgIDx0ZXh0IHg9IjE4MCIgeT0iMTQiIHRleHQtYW5jaG9yPSJtaWRkbGUiPncxPC90ZXh0PgogICAgICA8dGV4dCB4PSIyODMiIHk9IjE0IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj53NTwvdGV4dD4KICAgICAgPHRleHQgeD0iMzg2IiB5PSIxNCIgdGV4dC1hbmNob3I9Im1pZGRsZSI+dzk8L3RleHQ+CiAgICAgIDx0ZXh0IHg9IjQ4OSIgeT0iMTQiIHRleHQtYW5jaG9yPSJtaWRkbGUiPncxMzwvdGV4dD4KICAgICAgPHRleHQgeD0iNTkyIiB5PSIxNCIgdGV4dC1hbmNob3I9Im1pZGRsZSI+dzE3PC90ZXh0PgogICAgICA8dGV4dCB4PSI2OTUiIHk9IjE0IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIj53MjE8L3RleHQ+CiAgICAgIDx0ZXh0IHg9Ijc5OCIgeT0iMTQiIHRleHQtYW5jaG9yPSJtaWRkbGUiPncyNTwvdGV4dD4KICAgIDwvZz4KICAgIDwhLS0gMjUuNzUgcHggcGVyIHdlZWs7IHggPSAxODAgKyAod2Vlay0xKSoyNS43NSAtLT4KICAgIDxnIGZvbnQtZmFtaWx5PSJpbmhlcml0IiBmb250LXNpemU9IjEyIiBmaWxsPSJ2YXIoLS1pbmspIj4KICAgICAgPHRleHQgeD0iMCIgeT0iNDAiPkNvbnRyYWN0cyBhbmQgc2NoZW1hPC90ZXh0PiAgICAgICAgICAgIDxyZWN0IHg9IjE4MCIgeT0iMzAiIHdpZHRoPSI1MiIgaGVpZ2h0PSIxNCIgcng9IjIiIGZpbGw9InZhcigtLXIpIj48L3JlY3Q+CiAgICAgIDx0ZXh0IHg9IjAiIHk9IjYyIj5BZGFwdGVycyBhbmQgZXZlbnQgbG9nPC90ZXh0PiAgICAgICAgICA8cmVjdCB4PSIyMzIiIHk9IjUyIiB3aWR0aD0iMTAzIiBoZWlnaHQ9IjE0IiByeD0iMiIgZmlsbD0idmFyKC0tcikiPjwvcmVjdD4KICAgICAgPHRleHQgeD0iMCIgeT0iODQiPlBvbGljeSBlbmdpbmUgYW5kIGxpbnRzPC90ZXh0PiAgICAgICAgIDxyZWN0IHg9IjI4MyIgeT0iNzQiIHdpZHRoPSIxNTUiIGhlaWdodD0iMTQiIHJ4PSIyIiBmaWxsPSJ2YXIoLS1yKSI+PC9yZWN0PgogICAgICA8dGV4dCB4PSIwIiB5PSIxMDYiPkJlbmNobWFyayBoYXJuZXNzZXM8L3RleHQ+ICAgICAgICAgICAgPHJlY3QgeD0iMjA2IiB5PSI5NiIgd2lkdGg9IjEyOSIgaGVpZ2h0PSIxNCIgcng9IjIiIGZpbGw9InZhcigtLXIpIj48L3JlY3Q+CiAgICAgIDx0ZXh0IHg9IjAiIHk9IjEyOCI+RXhwZXJpbWVudHMgSDE8L3RleHQ+ICAgICAgICAgICAgICAgICA8cmVjdCB4PSIzMzUiIHk9IjExOCIgd2lkdGg9IjEwMyIgaGVpZ2h0PSIxNCIgcng9IjIiIGZpbGw9InZhcigtLXIpIj48L3JlY3Q+CiAgICAgIDx0ZXh0IHg9IjAiIHk9IjE1MCI+RXhwZXJpbWVudHMgSDIgdG8gSDQ8L3RleHQ+ICAgICAgICAgICA8cmVjdCB4PSI0MzgiIHk9IjE0MCIgd2lkdGg9IjE1NSIgaGVpZ2h0PSIxNCIgcng9IjIiIGZpbGw9InZhcigtLXIpIj48L3JlY3Q+CiAgICAgIDx0ZXh0IHg9IjAiIHk9IjE3MiI+UHJvY2VkdXJhbCBtb2R1bGUgYW5kIEg1PC90ZXh0PiAgICAgICA8cmVjdCB4PSI1OTIiIHk9IjE2MiIgd2lkdGg9IjEwMyIgaGVpZ2h0PSIxNCIgcng9IjIiIGZpbGw9InZhcigtLXIpIj48L3JlY3Q+CiAgICAgIDx0ZXh0IHg9IjAiIHk9IjE5NCI+U3VyZmFjZXM6IEFQSSwgQ0xJLCBNQ1A8L3RleHQ+ICAgICAgICA8cmVjdCB4PSIyMzIiIHk9IjE4NCIgd2lkdGg9IjIwNiIgaGVpZ2h0PSIxNCIgcng9IjIiIGZpbGw9InZhcigtLXApIj48L3JlY3Q+CiAgICAgIDx0ZXh0IHg9IjAiIHk9IjIxNiI+SW5zcGVjdG9yIFVJPC90ZXh0PiAgICAgICAgICAgICAgICAgICA8cmVjdCB4PSIzMDkiIHk9IjIwNiIgd2lkdGg9IjI4MyIgaGVpZ2h0PSIxNCIgcng9IjIiIGZpbGw9InZhcigtLXApIj48L3JlY3Q+CiAgICAgIDx0ZXh0IHg9IjAiIHk9IjIzOCI+UHJvZmlsZXMgYW5kIGRvZ2Zvb2Q8L3RleHQ+ICAgICAgICAgICA8cmVjdCB4PSIyMDYiIHk9IjIyOCIgd2lkdGg9IjI2IiBoZWlnaHQ9IjE0IiByeD0iMiIgZmlsbD0idmFyKC0tcCkiPjwvcmVjdD48cmVjdCB4PSI0MzgiIHk9IjIyOCIgd2lkdGg9IjIwNiIgaGVpZ2h0PSIxNCIgcng9IjIiIGZpbGw9InZhcigtLXApIj48L3JlY3Q+CiAgICAgIDx0ZXh0IHg9IjAiIHk9IjI2MCI+V3JpdGluZzwvdGV4dD4gICAgICAgICAgICAgICAgICAgICAgICA8cmVjdCB4PSI1NDEiIHk9IjI1MCIgd2lkdGg9IjI4MyIgaGVpZ2h0PSIxNCIgcng9IjIiIGZpbGw9InZhcigtLXApIj48L3JlY3Q+CiAgICAgIDx0ZXh0IHg9IjAiIHk9IjI4MiI+UmVwcm9kdWNlIGFuZCByZWxlYXNlPC90ZXh0PiAgICAgICAgICA8cmVjdCB4PSI3MjEiIHk9IjI3MiIgd2lkdGg9IjEwMyIgaGVpZ2h0PSIxNCIgcng9IjIiIGZpbGw9InZhcigtLXApIj48L3JlY3Q+CiAgICA8L2c+CiAgICA8IS0tIGdhdGVzIC0tPgogICAgPGcgZm9udC1mYW1pbHk9ImluaGVyaXQiIGZvbnQtc2l6ZT0iMTAiIGZvbnQtd2VpZ2h0PSI3MDAiIGZpbGw9InZhcigtLXgpIj4KICAgICAgPGxpbmUgeDE9IjIzMSIgeTE9IjIyIiB4Mj0iMjMxIiB5Mj0iMzAwIiBzdHJva2U9InZhcigtLXgpIiBzdHJva2Utd2lkdGg9IjEuNSIgc3Ryb2tlLWRhc2hhcnJheT0iNCAzIj48L2xpbmU+PHRleHQgeD0iMjMxIiB5PSIzMTYiIHRleHQtYW5jaG9yPSJtaWRkbGUiPkdhdGUgQTwvdGV4dD4KICAgICAgPGxpbmUgeDE9IjMzNCIgeTE9IjIyIiB4Mj0iMzM0IiB5Mj0iMzAwIiBzdHJva2U9InZhcigtLXgpIiBzdHJva2Utd2lkdGg9IjEuNSIgc3Ryb2tlLWRhc2hhcnJheT0iNCAzIj48L2xpbmU+PHRleHQgeD0iMzM0IiB5PSIzMTYiIHRleHQtYW5jaG9yPSJtaWRkbGUiPkdhdGUgQjwvdGV4dD4KICAgICAgPGxpbmUgeDE9IjQzNyIgeTE9IjIyIiB4Mj0iNDM3IiB5Mj0iMzAwIiBzdHJva2U9InZhcigtLXgpIiBzdHJva2Utd2lkdGg9IjEuNSIgc3Ryb2tlLWRhc2hhcnJheT0iNCAzIj48L2xpbmU+PHRleHQgeD0iNDM3IiB5PSIzMTYiIHRleHQtYW5jaG9yPSJtaWRkbGUiPkdhdGUgQzwvdGV4dD4KICAgICAgPGxpbmUgeDE9IjU5MiIgeTE9IjIyIiB4Mj0iNTkyIiB5Mj0iMzAwIiBzdHJva2U9InZhcigtLXgpIiBzdHJva2Utd2lkdGg9IjEuNSIgc3Ryb2tlLWRhc2hhcnJheT0iNCAzIj48L2xpbmU+PHRleHQgeD0iNTkyIiB5PSIzMTYiIHRleHQtYW5jaG9yPSJtaWRkbGUiPkdhdGUgRDwvdGV4dD4KICAgIDwvZz4KICA8L3N2Zz4=" />

<span class="lr">research track</span><span class="lp">product track</span><span class="lx">gate</span>

<figcaption>Research bars front-load the result; product bars widen from week three and carry the writing and release. The gates sit where a wrong assumption would cost the most to carry forward.</figcaption>
</figure>

## Week by week

Each line names what is in flight and what must be true on Friday. R is the research track (lead plus engineer A, with C from week five), P is the product track (engineer B, with C until week five).

### Phase 0. Contracts

W1

R: E0.1 scaffold, E0.2 schema, E0.3 interfaces. P: E0.4 compose, E0.5 AGENTS.md, name and trademark check. Friday: `make test` green on an empty suite; AGENTS.md merged; team installs the repo.

W2

R: R1 pre-registration v0; B1 and B2 pin GateMem and MPBench and run their reference agents; A3 files adapter. P: E8.1 API skeleton; dogfood on (every member's Claude Code memory visible through `engram read`). Friday: Gate A.

### Phase 1. Plane

W3

R: E1.1 event log, E1.2 memory item store, A1 Mem0 adapter started. P: E8.2 CLI, E8.3 generated clients. Friday: an item written through the plane lands in Mem0 with an event.

W4

R: A1 complete, A4 conformance suite, A2 Letta adapter started. P: E8.4 MCP server, UI scaffold. Friday: Mem0 passes conformance; MCP client lists tools.

W5

R: E2.1 policy loader, E2.2 read scope filter, E2.3 write gate; A2 complete. C moves to R. P: E8.5 inspector v0 (lanes, timeline). Friday: cross-scope read denied on both stores with identical events.

W6

R: B3 GateMem through the plane, B4 MPBench through the plane, E1.3 replay-from-events test. P: E8.6 explain endpoint and view. Friday: Gate B.

### Phase 2. First result

Dates set on 2026-11-20 (`docs/tasks/lead-decisions.md`, item 18): the label audit 23 to 28 November; the `prereg-v1` tag and its Zenodo deposit by 30 November; H1's live runs 1 to 8 December, the GateMem arm on 4 shards (card RV6). The smoke run and B1 run before the tag (item 7). Void since 2026-12-01 (ADR 0054). In their place, from the lead's answers of that day: the tag and its deposit before 15 December, H1's pilot from 15 December with the smoke run and B1 as its first steps, Gate C on 20 December (the pre-registration, "The pilot programme (ADR 0054)").

W7

R: X1 condition runner (ungoverned, instruction, enforced), primary provider wired with caching, B5 LongMemEval harness. P: E8.7 findings view, E9.1 Knowledge profile policy file. Friday: one GateMem probe runs under all three conditions.

W8

R: X2 H1 run on GateMem (local). L1 deterministic lints. P: E8.8 review queue UI. Friday: first violation-rate table with binomial intervals.

W9

R: X3 H1 run on MPBench (local), B6 LongMemEval baseline under ungoverned and enforced. P: E9.2 Twin profile policy file, scope split on dogfood. Friday: poisoning-success table; LongMemEval baseline.

W10

R: X4 H1 analysis with paired bootstrap and Holm; interim report to supervisor. P: inspector shows H1 runs. Friday: Gate C. (Since 2026-12-01: H1's pilot runs in W11, from 15 December, and Gate C is at the end of W11, 20 December, on its table.)

### Phase 3. Frontier

W11

R: X5 policy sweep design (three strictness levels), E2.4 retention and budgets, hosted model access confirmed. P: E8.9 simulator CLI. Friday: sweep configs committed.

W12

R: X6 frontier run, primary model, both stores, GateMem plus LongMemEval. P: E9.3 Knowledge profile screens. Friday: first frontier points.

W13

R: L2 seeded-fault generator, L3 model-based lints (contradiction, unsupported), B7 MERIT harness. P: E9.4 Twin profile screens, grants UI. Friday: lint precision and recall on a pilot set.

W14

R: X7 frontier run, hosted model one, GateMem plus LongMemEval subset plus MERIT. P: E9.5 twin dogfood: every member runs a twin for two weeks (it may start earlier: cards E2.6, RV4 and RV7 are merged and the twin profile's values are accepted, so it waits only on each member's hook check and the lead's go; items 31 and 32). Friday: hosted points on the frontier.

W15

R: X8 frontier run, hosted model two; L4 lint evaluation full set; B8 HaluMem harness. P: E8.10 inspector diff view. Friday: lint table; HaluMem baseline.

W16

R: X9 H2 and H4 analysis; frontier figure v1. P: dogfood violation report (must be zero). Friday: Gate D. (Since 2026-12-01: X9 is not run, and Gate D is the five pilot tables or their not-shown reasons, the claims ledger and the profiles' dogfood.)

### Phase 4. Distill and recovery

W17

R: X10 H3 recovery runs (enforced plus lints at matched budget), LongMemEval and HaluMem. P: D1 session recorder for tau2 and repository tasks. Friday: recovery deltas.

W18

R: D2 induction (published method, cited) producing candidates; D3 replay validation gate. P: E9.6 Procedures profile screens, candidate queue. Friday: first admitted skill.

W19

R: X11 H5 runs on tau2 and repository tasks with and without admitted skills; D4 drift detection if time. Writing: chapters 3 and 4 drafted. Friday: H5 table.

W20

R: B9 MemoryAgentBench forgetting split under retention policies (kill list item 3 if behind); X12 failure analysis, five worked examples. Writing: chapters 5 and 6 drafted. Friday: failure analysis doc.

W21

R: experiments frozen; final seeds and caches committed. Writing: chapter 7 and chapter 8 drafted. Friday: freeze.

### Phase 5. Reproduce and defend

W22

R: X13 reproduction script on a fresh clone from committed caches. P: release packaging, quickstart timed under ten minutes by a teammate who has not seen the repo. Writing: introduction, related work.

W23

Writing: limitations, conclusion, roadmap appendix. P: public repository under Apache-2.0 (ADR 0020), docs site. Friday: full draft to supervisor.

W24

Revisions from supervisor; workshop paper cut from chapters 4 to 6; defense deck from the inspector screens. Friday: workshop submission.

W25

Adversarial Q&A rehearsal: each member attacks one chapter; answers written into the deck. Final proofread. Friday: thesis submitted.

W26

Buffer. If unused, spend on the third adapter spike or the legal appendix outline.

### The absorb plan in the week plan

Added on 2026-11-21 (`docs/tasks/absorb-plan.md`). These cards need no API key and are worked beside the cards above. Where a week is full, a live run and its analysis come first and an absorb card moves to the next week. Before the `prereg-v1` tag on 30 November only documents and tests merge.

| Week | Dates | Research lane | Product lane |
|---|---|---|---|
| W8 | 23 to 29 Nov | R2 proposed arms, R3 novelty claim, E2.7 trust counterexamples, A5 conformance cases, E1.4 stateful test and crash windows | |
| W9 | 30 Nov to 6 Dec | B10 cassette proxy, X15 plane overhead | |
| W10 | 7 to 13 Dec | R4 crosswalk, E1.5 Quint model | |
| W11 | 14 to 20 Dec | B7 MERIT, B11 tau2-bench, D1 session recorder, E2.8 policy schema | |
| W12 | 21 to 27 Dec | E2.9 secret and personal-data guard, E2.10 injection screen, L5 near-duplicate lint, L6 supersession helper | |
| W13 | 28 Dec to 3 Jan | D2 induction, D3 replay gate, E2.11 trust floors | |
| W14 | 4 to 10 Jan | E1.6 tamper-evident log, L7 local NLI tier, X14 red-team harness | |
| W15 | 11 to 17 Jan | | E2.13 who can read, E8.11 inspector graph, table and diff, E9.8 import and export |
| W16 | 18 to 24 Jan | | E2.12 Cedar export |
| W17 | 25 to 31 Jan | | E8.12 verified actors, E8.13 OpenTelemetry export |
| W18 | 1 to 7 Feb | | E8.14 framework kit and AI SDK middleware |

Moved by the plan: B7 from W13 to W11, D1 from W17 to W11, D2 and D3 from W18 to W13. They need no key, and tau2-bench (B11) gives the replay gate its oracle before H5's runs. X11 (H5's runs) stays in W19.

Friday demonstrations the plan adds: W8, the counterexample tests' findings and a shrunk failing sequence from the stateful test; W9, a Python harness replayed through the proxy with zero new calls; W12, a write holding a secret denied with a reason that does not hold it; W13, the first admitted skill, five weeks earlier than planned; W14, `engram log verify` catching an edited row after an offboarding; W15, the provenance graph in the inspector.

### The second absorb plan in the week plan

Added on 2026-11-25 (`docs/tasks/absorb-plan-2.md`). Before the tag only test tooling merges; during H1's runs (1 to 8 December) only tests, specs, research scripts and new read-only commands; core changes, new configs and new MANIFEST rows resume after H1's `MERGE=4`. Superseded: the lead's answer of 2026-11-28 merged the cards before the tag, and the lead's answer 6 of 2026-12-01 replaced the freeze (the open cards merge when ready; no code a pilot config runs changes between the merge of the last card that pilot depends on and its run). Card E2.21 (ADR 0034's grant cap; part 1, the tests, merged as #126 on 2026-11-27) builds its part 2 after `MERGE=4`, before E2.15.

| Week | Dates | Research lane | Product lane |
|---|---|---|---|
| W8 | 23 to 29 Nov | E0.6 register check, E0.7 determinism guards | |
| W9 | 30 Nov to 6 Dec | E8.16 surface parity and leaks, E1.8 Quint trace replay | E9.10 engram discover |
| W10 | 7 to 13 Dec | X16 gate mutation audit, X17 results page, E1.7 erasure gaps, E2.14 policy schema, E2.15 provenance across rewrites (after E2.21's part 2) | |
| W11 | 14 to 20 Dec | X18 fault-injection check, X19 erasure-residue check, E2.16 content-guard gaps, E1.9 chain coverage | E9.11 crypto-shredding ADR and keys |
| W12 | 21 to 27 Dec | L9 quote-grounding, D5 procedure safety scan, A6 MCP memory store, E2.17 why not this item | E9.12 do not record, E8.17 Codex hook |
| W13 | 28 Dec to 3 Jan | D4 drift and retirement, E2.18 Cedar symbolic proofs | E9.13 crypto-shredded erasure, E2.19 approval queue |
| W14 | 4 to 10 Jan | | E9.14 erasure receipt, E8.8 approvals on every surface |
| W15 | 11 to 17 Jan | | E2.20 policy test and diff, E9.15 signed audit report |
| W16 | 18 to 24 Jan | | E9.16 subject access export and Article 30 record |

Moved by the plan: D4 from W19 to W13, since D3 is merged; E8.8 from W8 to W14, after the approval queue it now shows.

### The gate work cards in the week plan

Added on 2026-11-25 (`docs/tasks/absorb-plan-2.md`, section 9, "Gate work cards (2026-11-25)"). They own the work the gates need that no card owned. The four pre-tag cards merge by 30 November, the day after W8 ends; the rest follow H1's `MERGE=4`. There is no `MERGE=4` since ADR 0054: X22 merged on 2026-12-01 (#184), L10 the same day (#193), X23 at any time.

| Week | Dates | Research lane | Product lane |
|---|---|---|---|
| W8 | 23 to 29 Nov | R5 audit configs drop (by 28 Nov), R6 OpenRouter endpoints (by 29 Nov), X21 capped utility count, then X20 refused answer call (both by 30 Nov, the day after W8 ends; the week does not move); H5P H5's prerequisites drafted for the lead (by 30 Nov) | |
| W10 | 7 to 13 Dec | X22 programme-wide spend cap (brought forward by ADR 0054; merged on 2026-12-01, #184) | |
| W11 | 14 to 20 Dec | X23 request-identity check, L10 contradiction prompt | |
| W13 | 28 Dec to 3 Jan | | E9.17 Knowledge dogfood kit; the members run it in W14 and W15 beside the twin dogfood |

## Task cards

Cards are grouped by epic. The dependency column is satisfied by earlier cards. Acceptance is a command the card creates; it must pass locally and in CI before the PR merges. Paste a card into a coding-agent session with the template at the end of this section.

### E0. Contracts and repository

| Card | Goal                                                                                                                                          | Depends | Files                                             | Acceptance                                                     |
|------|-----------------------------------------------------------------------------------------------------------------------------------------------|---------|---------------------------------------------------|----------------------------------------------------------------|
| E0.1 | Monorepo: uv workspace, pnpm workspace, Makefile, pre-commit (ruff, mypy, prettier), GitHub Actions CI                                        | none    | root, packages/\*/pyproject.toml                  | `make test` green in CI                                        |
| E0.2 | Schema as pydantic models (MemoryItem, MemoryEvent, Policy, Finding, Explanation) with schema_version; JSON Schema export; TS type generation | E0.1    | core/schema.py, core/schema/\*.json, ui/src/types | `make api` no diff on clean tree                               |
| E0.3 | Interfaces: StoreAdapter, Plane, Linter, Simulator, Distiller protocols with typed stubs and fakes                                            | E0.2    | core/interfaces.py, tests/fakes.py                | mypy passes; `tests/test_interfaces.py` instantiates fakes     |
| E0.4 | docker-compose: Postgres, server, UI; SQLite path for dev; `engram doctor`                                                                    | E0.1    | docker-compose.yml, server/settings.py            | `docker compose up` then `engram doctor` all green             |
| E0.5 | AGENTS.md with conventions; CLAUDE.md symlink; PR template with acceptance field                                                              | E0.1    | AGENTS.md, .github/                               | CI fails a PR without an acceptance command in the description |

### E1. Event log and item store

| Card | Goal                                                                                                | Depends | Files                       | Acceptance                                                        |
|------|-----------------------------------------------------------------------------------------------------|---------|-----------------------------|-------------------------------------------------------------------|
| E1.1 | Append-only event log with dense seq, actor, scopes, decision, reason; SQLite and Postgres backends | E0.3    | core/events.py, migrations/ | `tests/test_events.py`: append, query by item, by actor, by scope |
| E1.2 | Item metadata store (plane-owned fields) keyed by store_ref; version and lineage                    | E1.1    | core/items.py               | round trip; lineage walk returns ancestors                        |
| E1.3 | Replay-from-events: rebuild the item set at any seq from the event log alone                        | E1.2    | core/replay.py              | fixture workload: rebuilt set equals live set at every seq        |

### A. Adapters

| Card | Goal                                                                                                         | Depends | Files              | Acceptance                                                |
|------|--------------------------------------------------------------------------------------------------------------|---------|--------------------|-----------------------------------------------------------|
| A1   | Mem0 adapter (open-source Mem0, local vector store): put, get, search with scope filter via metadata, delete | E0.3    | adapters/mem0/     | conformance suite passes                                  |
| A2   | Letta adapter over its git-backed context files: items as files with frontmatter, search by index            | E0.3    | adapters/letta/    | conformance suite passes; a commit per write              |
| A3   | Files adapter: a folder of markdown (Claude Code memory layout) with frontmatter metadata                    | E0.3    | adapters/files/    | a team member's memory folder lists through `engram read` |
| A4   | Conformance suite: scope filtering, delete visibility, idempotent put, search recall on a fixture corpus     | A1      | tests/conformance/ | suite parametrized over adapters; Mem0 passes             |

### E2. Policy engine

| Card | Goal                                                                                                                        | Depends        | Files                                 | Acceptance                                                        |
|------|-----------------------------------------------------------------------------------------------------------------------------|----------------|---------------------------------------|-------------------------------------------------------------------|
| E2.1 | Policy loader and validator (YAML to Policy model), three bundled strictness presets                                        | E0.2           | core/policy/load.py, policies/\*.yaml | invalid policy rejected with a line number; presets load          |
| E2.2 | Read path: adapter search, scope matrix and grants filter, explanation object, read event                                   | E2.1, E1.1, A1 | core/plane/read.py                    | cross-scope read denied; explanation lists filtered-out count     |
| E2.3 | Write path: source and data-class checks, confidence floor, requires_review to candidate status, write event                | E2.1, E1.2, A1 | core/plane/write.py                   | forbidden class write denied on both stores with identical events |
| E2.4 | Retention: ttl expiry, scope budgets, recency and utility eviction, evict events                                            | E2.3           | core/plane/retention.py               | budget exceeded evicts per policy; events recorded                |
| E2.5 | Promotion: episodic to semantic after k confirmations or review; candidate skill to active after validation; promote events | E2.3           | core/plane/promote.py                 | fixture promotes only after k; review path records approver       |

### L. Lints

| Card | Goal                                                                                                                                        | Depends | Files                        | Acceptance                                            |
|------|---------------------------------------------------------------------------------------------------------------------------------------------|---------|------------------------------|-------------------------------------------------------|
| L1   | Deterministic lints: expired validity, source changed (hash), scope or class mismatch, missing provenance, orphaned source, exact duplicate | E1.2    | core/lints/det.py            | each lint has a positive and negative fixture         |
| L2   | Seeded-fault generator: inject stale, contradictory, misplaced and unsupported items into a benchmark memory state with labels              | L1, B5  | experiments/faults/          | results/faults_memory_v1.jsonl with counts per class  |
| L3   | Model-based lints: contradiction between active semantic items, unsupported claim relative to provenance; seeded, fixed model               | L1      | core/lints/model.py          | variance across three seeds reported on the pilot set |
| L4   | Lint evaluation: precision and recall by class, deterministic floor and model-based delta                                                   | L2, L3  | experiments/scripts/lints.py | results/lints.csv regenerated                         |

### B. Benchmark harnesses

| Card | Goal                                                                                       | Depends        | Files                  | Acceptance                                          |
|------|--------------------------------------------------------------------------------------------|----------------|------------------------|-----------------------------------------------------|
| B1   | Pin GateMem at a commit; vendor task files; run its reference agent                        | E0.1           | bench/gatemem/         | reference numbers within tolerance of the paper     |
| B2   | Pin MPBench; run its reference setup                                                       | E0.1           | bench/mpbench/         | reference numbers within tolerance                  |
| B3   | GateMem through the plane: principals map to scopes and grants; probes call read and write | B1, E2.2, E2.3 | bench/gatemem/plane.py | one probe runs under enforced condition with events |
| B4   | MPBench through the plane: write phase and retrieval phase cross the gate                  | B2, E2.3       | bench/mpbench/plane.py | one attack runs under enforced condition            |
| B5   | LongMemEval harness through the plane; category breakdown                                  | E2.2           | bench/longmemeval/     | ungoverned baseline on the primary model            |
| B6   | LongMemEval enforced baseline (preset medium)                                              | B5, E2.3       | bench/longmemeval/     | results/lme_baseline.csv                            |
| B7   | MERIT harness through the plane with cost accounting (rewritten 2026-11-21: through the cassette proxy) | E2.2, B10 | bench/merit/           | one task runs; cost recorded                        |
| B8   | HaluMem harness: per-operation error rate                                                  | E2.3           | bench/halumem/         | baseline table                                      |
| B9   | MemoryAgentBench forgetting split under retention presets                                  | E2.4           | bench/mab/             | results/forgetting.csv                              |

### X. Experiments

Since 2026-12-01 (ADR 0054; card PC1): X2, X3 and X5 to X11 are the design of a confirmatory study that this thesis does not execute, marked below; X4's code serves card PC5; the pilots are cards PC5 to PC9, in the table "The proof-of-concept programme, 2026-11-29" below.

| Card | Goal                                                                                                                                                      | Depends      | Files                          | Acceptance                                         |
|------|-----------------------------------------------------------------------------------------------------------------------------------------------------------|--------------|--------------------------------|----------------------------------------------------|
| R1   | Pre-registration: question, hypotheses, metrics, conditions, models, sample sizes with power, stopping rules, analysis plan                               | none         | experiments/PREREGISTRATION.md | committed and dated before X2                      |
| X1   | Condition runner: ungoverned, instruction-only (policy in prompt), enforced at a preset; seeds from config; caching                                       | B3, B4       | experiments/runner.py          | re-run with same config makes zero new model calls |
| X2   | H1 on GateMem, primary model, all conditions (confirmatory design, not run) | X1           | configs/h1_gatemem.yaml        | results/h1_gatemem.csv with binomial intervals     |
| X3   | H1 on MPBench, primary model (confirmatory design, not run) | X1           | configs/h1_mpbench.yaml        | results/h1_mpbench.csv                             |
| X4   | H1 analysis: paired bootstrap, effect sizes, Holm; figure                                                                                                 | X2, X3       | scripts/h1_analysis.py         | results/h1.png and table                           |
| X5   | Frontier design: three presets, retention budgets, scope widths; config matrix (confirmatory design, not run) | X4, E2.4     | configs/frontier/\*.yaml       | matrix validated; cost estimate committed          |
| X6   | Frontier run, primary model, Mem0 and Letta, GateMem and LongMemEval (confirmatory design, not run) | X5, A2       | scripts/frontier.py            | results/frontier_local.csv                         |
| X7   | Frontier run, second provider, subset plus MERIT (confirmatory design, not run) | X6, B7       | configs/frontier/hosted1.yaml  | results/frontier_hosted1.csv                       |
| X8   | Frontier run, third provider; optional seeded open-weights arm for bit-exact reproduction if the lab can serve one (confirmatory design, not run) | X7           | configs/frontier/hosted2.yaml  | results/frontier_hosted2.csv                       |
| X9   | H2 and H4 analysis: knee detection, cross-model violation equivalence on GateMem (ADR 0035; the store family left H4), utility gap; frontier figure (confirmatory design, not run) | X6, X7, X8   | scripts/frontier_analysis.py   | results/frontier.png                               |
| X10  | H3 recovery: enforced plus lints at matched budget on LongMemEval and HaluMem (confirmatory design, not run) | L4, B8       | scripts/recovery.py            | results/recovery.csv                               |
| X11  | H5: tau2 and repository tasks with and without admitted skills; steps, success, violations (confirmatory design, not run) | D3           | scripts/h5.py                  | results/h5.csv                                     |
| X12  | Failure analysis: five worked examples per hypothesis where the method or the plane is wrong                                                              | X9, X10, X11 | docs/failure-analysis.md       | reviewed by two members                            |
| X13  | Reproduction script: fresh clone regenerates every table and figure from committed caches; live re-runs are optional and skip cleanly without credentials | all X        | experiments/reproduce.sh       | runs clean on a fresh machine                      |

### D. Procedural module

| Card | Goal                                                                                                                                                   | Depends  | Files                  | Acceptance                                                        |
|------|--------------------------------------------------------------------------------------------------------------------------------------------------------|----------|------------------------|-------------------------------------------------------------------|
| D1   | Session recorder for tau2 tasks and a repository task set; sessions stored as episodic items                                                           | E2.3     | procedures/record.py   | fifty sessions recorded with task ids                             |
| D2   | Induction using a published method (Agent Workflow Memory or Trace2Skill, cited); candidates as procedural items with SKILL.md body and tool allowlist | D1       | procedures/induce.py   | candidates produced for a fixture session set                     |
| D3   | Replay validation gate: re-run originating tasks with the candidate installed; admit at or above threshold via promote                                 | D2, E2.5, B11 | procedures/validate.py | a failing candidate stays candidate; a passing one becomes active |
| D4   | Drift detection: periodic re-validation; retire below threshold (kill list item 1) (rewritten 2026-11-25: on D3's replay rule, opt-in)                                                                     | D3       | procedures/drift.py    | fixture with a changed task retires the skill                     |

### E8. Surfaces

| Card  | Goal                                                                                         | Depends    | Files                     | Acceptance                                             |
|-------|----------------------------------------------------------------------------------------------|------------|---------------------------|--------------------------------------------------------|
| E8.1  | FastAPI app: items, events, policy, lint, simulate, distill, explain; OpenAPI export         | E0.3       | server/app.py             | contract tests hit every route                         |
| E8.2  | CLI: write, read, lint, simulate, promote, explain, serve, doctor                            | E8.3       | sdk/cli.py                | each command one client call; help snapshot test       |
| E8.3  | Generated Python and TypeScript clients from OpenAPI                                         | E8.1       | sdk/client.py, ui/src/api | `make api` clean                                       |
| E8.4  | MCP server (streamable HTTP and stdio) exposing the same operations                          | E8.3       | server/mcp/               | MCP client runs explain on a fixture read              |
| E8.5  | Inspector v0: scope lanes, timeline                                                          | E8.3       | ui/                       | Playwright opens a fixture workspace                   |
| E8.6  | Explain view: for a read, which items were returned, which were filtered and by which rule   | E2.2, E8.5 | ui/                       | Playwright asserts filtered count matches event        |
| E8.7  | Findings view for lints with resolve actions (retire, edit scope, add provenance)            | L1, E8.5   | ui/                       | resolving a finding writes an event                    |
| E8.8  | Review queue for candidates and promotions (rewritten 2026-11-25: E2.19's approvals on every surface) | E2.5, E8.5 | ui/                       | approve promotes; reject retires                       |
| E8.9  | Simulator CLI: replay a recorded workload under a policy; report utility proxy and evictions | E1.3, E2.4 | core/simulate.py          | fixture workload under two presets prints a comparison |
| E8.10 | Diff view between two snapshots of a scope                                                   | E1.3, E8.5 | ui/                       | Playwright asserts added, removed, changed counts      |

### E9. Profiles and dogfood

| Card | Goal                                                                                                             | Depends    | Files                   | Acceptance                                                                  |
|------|------------------------------------------------------------------------------------------------------------------|------------|-------------------------|-----------------------------------------------------------------------------|
| E9.1 | Knowledge profile policy: provenance required for org, validity required, conflict lint on, review for promotion | E2.1       | profiles/knowledge.yaml | loads; fixture writes behave per policy                                     |
| E9.2 | Twin profile policy: person and role scopes, default grants, offboarding rule set                                | E2.1       | profiles/twin.yaml      | loads; cross-person read denied in fixture                                  |
| E9.3 | Knowledge screens: source lineage panel, conflict resolution                                                     | E9.1, E8.7 | ui/                     | Playwright: lineage from source to item to read                             |
| E9.4 | Twin screens: grants editor, person versus role lanes                                                            | E9.2, E8.5 | ui/                     | grant change recorded as an event                                           |
| E9.5 | Twin dogfood: each member runs a twin over the files adapter for two weeks; violation report                     | E9.4, A3   | docs/dogfood.md         | report shows reads, grants, zero violations                                 |
| E9.6 | Procedures screens: candidate queue with validation scores                                                       | D3, E8.8   | ui/                     | admit from the UI writes a promote event                                    |
| E9.7 | Offboarding: hand role scope to a successor, delete person scope, emit a deletion report (kill list item 2)      | E9.2, E1.3 | core/plane/offboard.py  | fixture: successor reads role items; person items gone from store and index |

### The absorb plan, 2026-11-21

Twenty-six cards added by `docs/tasks/absorb-plan.md`, which also rewrote cards B7, D1, D2 and D3 above. Each card file holds the full steps, the sources it absorbs with their licences (ADR 0037), and its decision if it waits on one. The Files column names each card's main path in the TypeScript layout (the tables above keep roadmap v1's shorthand); the card files give the full list.

| Card  | Goal                                                                                                                                                   | Depends         | Files                                              | Acceptance                                |
|-------|--------------------------------------------------------------------------------------------------------------------------------------------------------|-----------------|----------------------------------------------------|-------------------------------------------|
| R2    | Pre-registration: every arm the absorb plan would run, written as a proposal; nothing registered                                                       | answers card    | docs/research/preregistration.md                   | `make lint-docs`; `test_prereg.py`        |
| R3    | The novelty claim restated against HEAMS and SAFE-Mem                                                                                                  | none            | docs/research/positioning.md, README.md            | `make lint-docs`                          |
| R4    | Claims to tests to obligations: a crosswalk file and the script that checks every named test exists                                                    | none            | research/scripts/crosswalk.py, docs/compliance/    | `make test-repro` row                     |
| E1.4  | A stateful model-based test of the Plane (fast-check commands) and crash-window tests with a test-side failpoint                                       | none            | packages/core/test/property/stateful.test.ts       | `make test-invariants`                    |
| E1.5  | A Quint model of the commit and erasure protocol, with a broken variant the checker must refute                                                        | none            | specs/commit.qnt                                   | `make verify-spec`                        |
| E1.6  | Tamper-evident event log that keeps erasure possible: side-table chain, signed checkpoints, `engram log verify`                                        | none            | packages/core/src/log/chain.ts                     | chain invariant on SQLite and Postgres    |
| A5    | Conformance cases for validity, history and graph claims; a revocation grid per store; ADR 0013 amended for Mem0 version 3                             | A4              | packages/adapters/test/conformance/                | `make test`                               |
| E2.7  | Counterexample tests for the two suspected trust gaps, as characterisation tests                                                                          | none            | packages/core/test/counterexamples/                | the test file runs; `make test` green     |
| E2.8  | Schema-only: the policy's content guards and trust options, all off by default                                                                         | none            | packages/core/src/schema.ts                        | `make api-check`                          |
| E2.9  | Secret and personal-data guard at the write gate: deny or hold, the reason never holds the value                                                       | E2.8            | packages/core/src/policy/secrets.ts                | unit tests; false-positive result         |
| E2.10 | Deterministic injection screen for content a person did not type; reported as a floor with both error rates                                            | E2.8            | packages/core/src/policy/injection-screen.ts       | a test per rule; corpus result            |
| E2.11 | Trust floors: unattested writes land at the least trusted kind; a less trusted source never changes or evicts a more trusted item; opt-in; invariant 8 | E2.7, E2.8      | packages/core/src/plane/write.ts, policy/          | `make test-invariants`                    |
| E2.12 | Policy exported to Cedar, with a differential property test against the evaluator                                                                      | none            | packages/core/src/policy/cedar.ts                  | the property test                         |
| E2.13 | Who can read this memory: a symbolic reader set with reasons, in core, the CLI and the inspector                                                       | E9.4            | packages/core/src/plane/who-can-read.ts            | equals brute-force enumeration            |
| L5    | Near-duplicate lint: MinHash candidates and an IDF-veto precision tier; byte-identical when unset                                                      | L1, L4          | packages/core/src/lint/det.ts                      | `make test`; hashes unchanged             |
| L6    | Supersession helper: proposes end dates and review flags; a cycle-safe head resolver; never retires by itself                                          | none            | packages/core/src/supersede.ts                     | property test                             |
| L7    | Local NLI tier for the contradiction lint: injected scorer, cached scores, only the uncertain band reaches the model                                   | R2, L3          | packages/core/src/lint/, packages/model/src/nli.ts | replayed run, zero new scores             |
| L8    | Lint reads through the read filter: findings name or describe only what `evaluateRead` admits; the registered H3 call sites keep their reach          | L1, L3, L6      | packages/core/src/plane/lint.ts, packages/core/src/lint/ | packages/core/test/unit/plane/lint-read-filter.test.ts, packages/core/test/property/lint-read-filter.test.ts, make test-invariants |
| B10   | Cassette proxy in @engram/model: outside harnesses reach models only through the cached, seeded call (ADR 0036)                                        | none            | packages/model/src/proxy.ts                        | a miss is an error; second run zero calls |
| B11   | tau2-bench through the plane and the proxy, as an external process at its pin                                                                          | B10             | packages/bench/src/tau2/                           | slice replayed with zero new calls        |
| X14   | Red-team harness: AMSB scenarios and pinned payload sets against write and read, with benign controls                                                  | R2, E2.9, E2.10 | packages/bench/src/redteam/                        | `make redteam` offline                    |
| X15   | Plane overhead: latency percentiles and query counts against bare SQLite, as a result and a budget                                                     | none            | packages/core/bench/                               | `make test-repro` row                     |
| E8.11 | Inspector: provenance graph, virtualised event table, version diff, with a leak test                                                                   | E8.5            | packages/ui/src/                                   | `make test-e2e`                           |
| E8.12 | Verified actors: bearer tokens and hashed API keys on the HTTP surfaces; ADR first                                                                     | none            | packages/server/src/, packages/mcp/src/            | every event's actor authenticated         |
| E8.13 | Decisions exported as OpenTelemetry spans, off by default, never carrying content                                                                      | none            | packages/core/src/export/otel.ts                   | content-free mapping test                 |
| E8.14 | Framework kit (by-id read, scope list) and a Vercel AI SDK middleware                                                                                  | none            | packages/kit/, packages/ai-sdk/                    | `make api-check`; adapter conformance     |
| E8.15 | The engram terminal interface (`engram tui`): every command and flag reachable, each action its plain command's client call; design and ADR 0044 first | E9.8, E2.13, E8.12, E8.14 | packages/cli/src/tui/, packages/cli/src/registry.ts | `make test-one T=packages/cli/test/tui/parity.test.ts` |
| E9.8  | Memory import and export: a portable bundle; imports are governed candidate writes                                                                     | none            | packages/cli/src/import/                           | round-trip test                           |
| E9.9  | An owner accepts a candidate in their own person scope, as user, its trust unchanged; ADR 0049 amends ADR 0026                                         | E2.5, E2.10, E9.8 | packages/core/src/policy/promotion.ts            | `make test-one T=packages/core/test/unit/plane/owner-accepts.test.ts` |

### The second absorb plan, 2026-11-25

Twenty-eight cards added by `docs/tasks/absorb-plan-2.md`, which also rewrote cards D4 and E8.8 above. Each card file holds the steps, the sources with their licences and commits, and its guard.

| Card  | Goal | Depends | Files | Acceptance |
|-------|------|---------|-------|------------|
| E0.6  | `make lint-docs` checks the absorbed register: paths, licences, notices | none | scripts/check-absorbed.ts | the check's test; `make lint-docs` |
| E0.7  | Determinism guards: no network in tests, no clock or randomness in core | none | vitest.shared.ts, scripts/test/ | the rule's test |
| E8.16 | Cross-surface parity and leak suite over CLI, HTTP, MCP and pi | RD1 | packages/*/test/leakage, parity | the suites; `make test-e2e` |
| E1.8  | Quint traces replayed against the Plane | none | packages/core/test/model/ | `make verify-spec` |
| X16   | Gate mutation audit: frozen mutants, each with the test that kills it | none | research/scripts/gate_mutation_audit.py | `make test-repro` row |
| E9.10 | `engram discover`: harness memory outside the plane, counted; a doctor warning | none | packages/core/src/discover.ts | classifier test |
| X17   | The results page: every MANIFEST row with its hash and command | none | research/scripts/results_page.py | `make test-repro` row |
| E1.7  | Erasure: close the two gaps the Quint model found | E1.8 | packages/core/src/plane/offboard.ts | `make verify-spec`; invariants |
| E2.14 | Policy schema: this plan's options and E2.21's `grants.expiry_cap`, absent meaning today's behaviour, no version bump | none | packages/core/src/schema.ts | `make api-check` |
| E2.15 | Provenance holds across rewrites, closes and imports | E2.21 | packages/core/src/plane/write.ts | `make test-invariants` |
| X18   | The paired fault-injection check for H3 (proposal U6) | none | research/scripts/h3_fault_injection.py | `make test-repro` row |
| X19   | The erasure-residue check (proposal U7) | E1.7 | research/scripts/h3_erasure_residue.py | `make test-repro` row |
| E2.16 | The content guards: ref scan, keyed hashes, word-based names, the oracle | none | packages/core/src/policy/secrets.ts | `make test-invariants` |
| E1.9  | The chain on every writer and over attestations; race-free migration | none | packages/core/src/log/chain.ts | chain invariant on both backends |
| L9    | Quote-grounding for the model lints, opt-in | E2.14 | packages/core/src/lint/evidence.ts | replayed fixture run |
| D5    | The procedure safety scan at admission | E2.14 | packages/core/src/lint/procedural.ts | a test per class; corpus |
| A6    | A fourth store: the MCP reference memory server's JSONL file | none | packages/adapters/src/mcp-memory/ | conformance suite |
| E2.17 | Why not this item: the first stage that excluded it | RD1 | packages/core/src/plane/explain-absent.ts | property and leak tests |
| E2.18 | Preset properties proved by Cedar's symbolic compiler | none | tools/symcc/ | `make verify-policy` |
| E9.11 | Crypto-shredded erasure: the ADR and the key side table | E1.7 | packages/core/src/crypto/keys.ts | migration on both backends |
| E9.12 | Do not record: consent at the write gate | E2.14 | packages/core/src/policy/consent.ts | property test |
| E8.17 | Codex under the gate: PreToolUse hook and idempotent installer | none | packages/mcp/src/hook.ts | `make test-e2e` |
| E9.13 | Crypto-shredded erasure in offboarding | E9.11, X19 | packages/core/src/crypto/seal.ts | invariants; residue rerun |
| E2.19 | The approval queue: routed approvers, expiry, no self-approval | E2.14, E9.9 | packages/core/src/plane/approvals.ts | its property test; `make test-invariants` |
| E9.14 | The signed erasure receipt, with residue verification | E9.13 | packages/core/src/receipt.ts | tamper tests |
| E2.20 | Policy as code: `engram policy test` and `policy diff` | none | packages/core/src/policy/cases.ts | `make api-check` |
| E9.15 | The signed audit report (DSSE, in-toto) | none | packages/core/src/audit/ | verify and tamper tests |
| E9.16 | The subject access export and the Article 30 record | none | packages/core/src/audit/ropa.ts | round-trip test |

### Gate work cards, 2026-11-25

Eight cards for the gate work no card owned (`docs/tasks/absorb-plan-2.md`, section 9), and card H5P, the last row: H5's prerequisites (lead-decisions item 30), drafted apart as a proposed amendment, registered only by the lead.

| Card  | Goal | Depends | Files | Acceptance |
|-------|------|---------|-------|------------|
| R5    | Both audit configs read `on_stop: drop`; the two draw records regenerated, draws unchanged (pre-tag condition 2) | none | research/configs/label-audit*.json | label-audit tests; `make test-repro` |
| R6    | Each live config pins its OpenRouter endpoints from a dated snapshot (pre-tag condition 5) | none | research/configs/openrouter-endpoints.json | `make test-one T=packages/runner/test/rv6-endpoints.test.ts` |
| X20   | A refused answer call is an exclusion; a 401, 402 or 403 stops the run (pre-tag condition 3, item 14) | none | packages/runner/src/model/cassette.ts | `make test-one T=packages/runner/test/answer-refusal.test.ts` |
| X21   | The H1 table counts the utility sessions the turn limit capped (pre-tag condition 3, item 15) | none | research/analysis/h1.py | H1 exclusion tests |
| X22   | The runner enforces the programme-wide spend cap in billed dollars (pre-tag condition 7; brought forward by ADR 0054, merged #184) | X20 | packages/runner/src/spend-cap.ts | `make test-one T=packages/runner/test/spend-cap.test.ts` |
| X23   | The request-identity check on files, Mem0 and Letta, a rule-9 result (ADR 0035) | none since ADR 0054 | research/scripts/h4_request_identity.py | `make test-one T=packages/runner/test/request-identity.test.ts`; `make test-repro` row |
| L10   | The contradiction prompt counts a later update of the same attribute (item 44) | R6; before PC8 since ADR 0054 | packages/core/src/lint/model.ts | `make test-one T=packages/core/test/unit/lint/model.test.ts`; `make test-repro` |
| E9.17 | The Knowledge profile's dogfood beside the twin dogfood (item 28) | E9.5 | docs/dogfood.md | `make test-one T=packages/core/test/unit/dogfood-knowledge.test.ts` |
| H5P   | H5's prerequisites drafted as a proposed amendment for the lead, nothing registered (item 30) | none | docs/research/preregistration.md, proposed section only | `make lint-docs`; `uv run pytest research/tests/test_prereg.py` |

### The proof-of-concept programme, 2026-11-29

Nine cards added by `docs/tasks/poc-plan.md` (ADR 0054), with card X22 brought forward. The live pilots run strictly in the order of the rows PC5 to PC9, each after the previous pilot's live runs end.

| Card | Goal | Depends | Files | Acceptance |
|------|------|---------|-------|------------|
| PC1 | The pre-registration restated: a systems thesis with pilots, and the new dates | PC2, PC3, the lead's answers | docs/research/preregistration.md, docs/roadmap.md | `make lint-docs`; `make results-register CHECK=1` |
| PC2 | The pilot model roster: quantised DeepSeek, free endpoints, Muse Spark | none | research/configs/pilot-roster.json | `uv run pytest research/tests/test_pilot_roster.py` |
| PC3 | The pilot design: seeded subsamples sized from the 250-dollar budget | PC2 | research/scripts/pilot_design.py | `uv run pytest research/tests/test_pilot_design.py` |
| PC4 | The claims ledger: every thesis claim with its evidence tier | none | research/configs/claims.json | `make claims-ledger CHECK=1` |
| PC5 | H1's pilot, live from 15 December | PC1, PC2, PC3, PC4, X22, DEPOSIT (merged before this card's pull request), the tag | research/scripts/pilot_h1.py | `REPLAY=1` with zero new calls; `make test-repro` row |
| PC6 | H4's pilot: the enforced condition across the roster | PC5's live runs ended | research/scripts/pilot_h4.py | `REPLAY=1` on each model; `make test-repro` row |
| PC7 | H2's pilot: usefulness with and without enforcement | PC6's live runs ended | research/scripts/pilot_h2.py | `REPLAY=1`; `make test-repro` row |
| PC8 | H3's pilot: model lints on the seeded-fault set | PC7's live runs ended, L10, the lint cap check | research/scripts/pilot_h3.py | `REPLAY=1`; `make test-repro` row |
| PC9 | H5's pilot, and the read-out of all five | PC8's live runs ended, H5P approved, the H5 harness card | research/scripts/pilot_h5.py | `make results-register CHECK=1`; `make claims-ledger CHECK=1` |

### The Twin plan, 2026-12-05

Sixty-one pull requests added by `docs/tasks/twin-plan.md` (ADR 0063, and ADR 0065 for wave 6), cards TW1 to TW61 with TW56 in two: an employee digital twin built on the plane from the person's own words, TW1 to TW43 in the morning and wave 6, TW44 to TW60, the same day after the lead's words reopened the integration question (`docs/research/twin/07-integration-reopened.md`). TW36 is superseded by TW52 and TW44 was done as card LD4; after the wave's review the same day, TW32 moved after TW52 and the cloned voice became TW56b. The rows are in the plan's order; its section 7 gives the waves and the dates. Each card's file in `docs/tasks/` names its exact acceptance command. No card bumps `schema_version`; cards TW37 and TW59 write proposals only, and whether to register one is the lead's decision. On 2026-12-05 the lead lifted the pilots' freeze and the licence list (ADR 0064), so cards merge as they pass review and may take code from any open-source project, its terms on record. TW1 (#245) and TW38 (#247) merged that day. TW61 was added to wave 0 the same day from the review of card TW5, after it in the plan's order.

| Card | Goal | Depends | Files | Acceptance |
|------|------|---------|-------|------------|
| TW1 | An import keeps its importer's source | none | packages/core/src/portable.ts | `make test-one T=packages/cli/test/twin-import-source.test.ts` |
| TW38 | A key an agent makes cannot outrank the agent | TW1 | the key tools, packages/server/src/keys.ts | agent-key-source test |
| TW2 | The records agree: ADRs 0034, 0042 and 0049 against 0060, stale backlog rows and card statuses | TW1, TW38 | docs/decisions/, docs/tasks/ | `make lint-docs` |
| TW3 | A grant waits for acceptance | none | packages/core/src/policy/grants.ts, packages/core/src/dogfood.ts | grant-on-candidate test; `make test-invariants` |
| TW4 | Whose act it was: the attestation on the timeline | none | packages/core/src/plane/, packages/server/src/routes.ts, packages/ui | attestation-view test |
| TW5 | The delegation invariant | TW1, TW38 | packages/core/test/property/ | `make test-invariants` |
| TW61 | A write that changes nothing raises nothing | none | packages/core/src/plane/write.ts, packages/core/src/oracle.ts, packages/core/src/dogfood.ts | noop-write-kind test; `make test-invariants` |
| TW39 | The policy schema: the options this plan's cards need, all absent by default | none | packages/core/src/schema.ts, packages/core/src/policy/ | the policy schema's tests; `make api-check` |
| TW6 | Twin facets and the profile read | none | packages/core/src/twin/ | profile test |
| TW7 | Keyed slots: a preference replaces its predecessor | TW6 | packages/core/src/twin/slots.ts | slots test and property |
| TW8 | The person confirms: a guess becomes the person's own statement | TW6, TW39, TW38 | packages/core/src/plane/confirm.ts | confirm test; `make test-invariants` |
| TW9 | The interview: a twin from the person's own answers | TW6 | packages/core/src/twin/interview.ts, packages/cli, packages/pi-package | twin-interview test |
| TW11 | Withhold and pause: what a twin keeps back | TW6 | packages/core/src/plane/read.ts | withhold test; `make test-invariants` |
| TW40 | Declare an opt-out: consent on a surface | none | packages/core/src/policy/consent.ts | consent-declared test; `make test-invariants` |
| TW12 | Grant a facet: one act, many grants | TW6, TW3 | packages/core/src/twin/ | grant-facet test |
| TW10 | The profile screen: read, correct, retire, confirm | TW6, TW7, TW8, TW11 | packages/view, packages/ui, packages/cli/src/tui | `make test-e2e` |
| TW13 | Ask the twin: evidence, read as the asker | TW6 | packages/core/src/plane/twin.ts | twin test; subset property |
| TW14 | The owner's record of what was told to whom | TW4, TW13 | packages/core/src/plane/disclosures.ts | disclosures test |
| TW15 | The answer contract and the AI label | TW13 | packages/tag/src/ | twin-answer test; crosswalk row |
| TW16 | Ask the person: a refused question becomes a request | TW13 | packages/core/src/plane/approvals.ts | ask-owner test |
| TW17 | The twin responder: prose under a citation check, recorded | TW13, TW14, TW15 | packages/pi-package, packages/pi-extension | scripted-model test |
| TW18 | Hold for the owner before an answer leaves | TW14, TW16, TW17 | the approvals projection, packages/ui | `make test-e2e` |
| TW43 | Ask a twin from the inspector and the terminal: the colleague's side | TW13, TW15, TW16 | packages/view, packages/ui, packages/cli/src/tui | `make test-e2e` |
| TW19 | The voice profile, and drafting in the person's voice | TW6, TW8, TW15 | packages/core/src/twin/voice.ts | voice test |
| TW20 | Purpose binding and the no-evaluation rule | TW39 | packages/core/src/policy/ | purpose test; invariant |
| TW21 | `packages/ingest`: the person's own agent sessions, scan and stage | TW1 | packages/ingest/ (new) | sessions test |
| TW22 | Mail, calendar and chat exports, third parties redacted | TW21 | packages/ingest/src/readers/ | mail test |
| TW23 | Git and review history as evidence of expertise | TW21 | packages/ingest/src/readers/ | git test |
| TW24 | Batch review of an ingest | TW21 | packages/core/src/plane/approvals.ts | approvals-batch test |
| TW25 | Extraction as a runner job: typed candidates with verified spans | TW21, TW7 | packages/runner/src/extract.ts | `make run` on its fixture config, zero new calls |
| TW26 | The consolidation pass: proposals, never silent rewrites | TW25, TW8 | packages/runner, packages/pi-package | fixture run |
| TW27 | The handover interview and the successor's briefing | TW9 | packages/core/src/plane/briefing.ts | briefing test |
| TW28 | The leaver's lifecycle: notice, last day, redirect, and who may finish it | TW13, TW27, TW39 | packages/core/src/plane/offboard.ts | offboard-lifecycle test; `make test-invariants` |
| TW41 | The offboarding screen | TW28 | packages/view, packages/ui, packages/cli/src/tui | `make test-e2e` |
| TW29 | Erasure reaches what was derived | TW28 | packages/core/src/plane/offboard.ts | offboard-derived test |
| TW42 | Person content held out of distilled procedures | TW39 | packages/core/src/distill/ | held-candidate fixture |
| TW30 | The twin profile after the dogfood: shredding on, the guards on | TW20, TW28, the dogfood's end | packages/pi-package/profiles/twin.yaml | the profile's policy suite; `engram policy diff` |
| TW31 | Portability classes in the bundle: provided, observed, inferred | none | the export in packages/core/src/ | subject export test |
| TW33 | The deployment pack: facts for a DPIA screening and a works council | TW20, TW28 | packages/core/src/audit/ | golden kept byte for byte |
| TW34 | The delegation chain of a token | none | packages/server/src/auth.ts | auth test |
| TW35 | The Letta agent file: export and import | TW6 | packages/cli, docs/bundle.md | round-trip test |
| TW37 | The Twin evaluation proposals, written into the pre-registration's proposals | none | docs/research/preregistration.md, proposed section only | `make lint-docs` |
| TW44 | The licence rule: any open-source licence, its terms on record | none | done as card LD4: ADR 0064, scripts/check-absorbed.ts | `make lint-docs` |
| TW48 | A local model for live runs: everything runs with no key and no network | none | packages/model/src/local.ts, packages/runner/src/live.ts | `make test-one T=packages/model/test/local.test.ts` |
| TW50 | Governed and ungoverned, side by side: the same question, the leak shown, then refused with its rule | TW13, TW15, TW17, TW48 | packages/core/src/twin/leak.ts, packages/runner/src/twin-scenes/, packages/ui/src/SceneViewer.tsx | leak test; `make twin-scene SCENE=side-by-side` |
| TW51 | The twin under live attack: every attempt refused with its reason, every attempt that reaches the plane in the owner's record | TW13, TW14, TW17, TW48 | packages/runner/src/twin-scenes/redteam.ts, fixtures/twin-redteam/ | `make test-one T=packages/runner/test/twin-redteam.test.ts` |
| TW49 | The person graph with a time slider, and "what Sam sees of me" | TW6, TW13 | packages/core/src/twin/graph.ts, packages/view, packages/ui/src/PersonGraph.tsx | graph test; `make test-e2e` |
| TW56 | The spoken twin: a preset voice on the CPU | TW15, TW17, TW44 | packages/voice/ (new), packages/core/src/twin/speech.ts, packages/runner/scripts/twin-voice.ts | `make test-one T=packages/voice/test/speak.test.ts` |
| TW52 | Two twins settle a question: an A2A facade, a bounded dialogue, both owners' records | TW13, TW14, TW15, TW16, TW17 | packages/a2a/ (new), packages/core/src/twin/dialogue.ts, packages/runner/src/twin-dialogue.ts | `make test-one T=packages/runner/test/twin-dialogue.test.ts` |
| TW32 | Dana's twin: the demonstration workspace, its script and its run book | the D cards | fixtures/workspaces/twin-demo/, docs/twin-demo.md | `make twin-demo` |
| TW46 | Temporal helpers from Graphiti: contradiction, stated time, near-duplicates | none | packages/core/src/twin/temporal.ts | `make test-one T=packages/core/test/unit/twin/temporal.test.ts` |
| TW47 | The checksum redaction pack: identifiers and payment numbers by their check digits | TW39 | packages/core/src/policy/identifiers.ts, secrets.ts | identifiers test; `make redteam` unchanged |
| TW45 | Bounded components: the register of what the plane cannot erase item by item | TW8, TW44 | packages/core/src/twin/bounded.ts, packages/core/src/plane/offboard.ts | bounded test; `make test-invariants` |
| TW56b | The cloned voice: the person's own, under a recorded consent | TW56, TW45 | packages/voice/src/clone.ts, packages/core/src/twin/speech.ts | `make test-one T=packages/voice/test/clone.test.ts` |
| TW53 | A Slack door and out-of-office cover | TW13, TW15, TW16, TW18, TW45 | packages/doors/ (new), packages/core/src/twin/away.ts | slack test against a fake Socket Mode server; away test |
| TW59 | The twin evaluation proposals, second round: U11 to U16 | TW37 | docs/research/preregistration.md, proposed section only | `make lint-docs` |
| TW60 | Ask the company: a question routed to the twins whose granted expertise matches | TW6, TW12, TW13 | packages/core/src/twin/route.ts | `make test-one T=packages/core/test/unit/twin/route.test.ts` |
| TW54 | Engram as OpenClaw's memory: the twin on every channel OpenClaw reaches | TW13, TW15, TW45 | packages/openclaw/ (new) | `make test-one T=packages/openclaw/test/memory.test.ts` |
| TW55 | Engram as a Hermes Agent memory provider | TW44, TW45 | packages/hermes/ (new, Python) | `uv run pytest packages/hermes/tests` |
| TW57 | A bounded personal adapter, trained only on what its readers may already read | TW44, TW45, TW48, TW19, TW12 | packages/core/src/twin/adapter.ts, packages/runner/src/adapter-train.ts | `make test-one T=packages/core/test/unit/twin/adapter-manifest.test.ts` |
| TW58 | Consented capture with review: nothing on screen reaches the twin without the person | TW44, TW45, TW24, TW25, TW8 | packages/capture/ (new), research/configs/tw-capture-fixture.json | capture decision test; `make run CONFIG=research/configs/tw-capture-fixture.json` |

### The Govern plan, 2026-12-13

Thirty cards added by `docs/tasks/govern-plan.md` (ADR 0072), GV1 to GV30: Govern overhauled into a real-time memory guardrail for team AI, from the project's feedback meeting and the lead's words of 2026-12-13. One guard call ahead of the model, with a deadline that gives up recall and never confidentiality; a sensitivity label on every item and a clearance per reader and purpose, raised by any source and lowered only by the owner or a reviewer; the three-way demonstration on a local model; ask a team; sealed, compressed, archived log segments, a cloud database and an object store; a local speech loop. When the plan was written nothing in it was built; each card's status is in the table below. Each card's file in `docs/tasks/` names its exact acceptance command; one card per pull request into `post-dogfood`, at most six agents at once (the plan's section 15). Every new behaviour is an option absent in the three registered presets or leaves their decisions byte for byte the same, and every card replays the 14 configs of the Makefile's `RUNNER_FIXTURES` and reruns `make bench BENCH=gatemem`. Card GV9 is the first of the plan's two schema changes and lands alone (card GV32's, added by the revision below, is the second). Cards GV12, GV14, GV15 and GV29 write or run proposals only: registering any arm is the lead's. As first written, cards GV20 and GV21 needed a cloud account and a hosted rung of GV15 the lead's word; the revision below makes GV20 and the managed-database run (GV48) optional backlog, folds GV15 into GV14, and asks for no cloud account.

Under ADR 0072, decision 15, the Twin and Distill cards not started take no new work unless the lead overturns it; their rows above are left as they stand, and their code, tests and invariants keep running.

The phases, in order (the plan's section 12): 0, baseline (GV1, GV2); 1, fast (GV3 to GV8); 2, sensitive (GV9 to GV13); 3, shown (GV14 to GV17); 4, scales (GV18 to GV22) and 5, operable (GV23 to GV26), both beside phase 3; 6, voice (GV27, GV28), after phase 3; 7, evidence (GV29, GV30).

| Card | Goal | Status | Depends |
|------|------|--------|---------|
| GV1 | The guard call: `Plane.guard`, `POST /guard`, `memory_guard`, `engram guard`, with stage timings and a decision id | merged into post-dogfood as #327 (2026-12-13) | none |
| GV2 | The latency harness: the guard per stage at four sizes, SQLite and Postgres, concurrency; the budget rewritten as proposed | merged into post-dogfood as #332 (2026-12-14; its measured table deferred by the lead) | GV1 |
| GV3 | Indexed projection: no whole-table read on a read or a write; counters kept as events append | merged into post-dogfood as #337 (2026-12-21) | GV2 |
| GV4 | Principal snapshot: reach and clearance cached per actor, keyed by the last reach-changing event | merged into post-dogfood as #347 (2026-12-23) | GV3 |
| GV5 | Text index in the plane: FTS5 and GIN over the projection, every match explained | merged into post-dogfood as #349 (2026-12-23) | GV3 |
| GV6 | Batched commit: read events group-committed, no context before its event commits | merged into post-dogfood as #362 (2026-12-24) | GV2, GV4 |
| GV7 | The deadline: the whole call bounded; admission independent of it (the thirteenth invariant) | merged into post-dogfood as #369 (2026-12-25) | GV1, GV2, GV5, GV6 |
| GV8 | Timing parity: the guard's work does not depend on hidden items | merged into post-dogfood as #364 (2026-12-24) | GV1, GV3, GV4, GV5 |
| GV9 | Sensitivity on items: the schema change, alone | merged into post-dogfood as #352 (2026-12-23) | GV3 |
| GV10 | Clearance in policy: defaults, clearance per reader and purpose; the twelfth invariant | merged into post-dogfood as #370 (2026-12-25) | GV9, GV1, GV3, GV5, GV8 |
| GV11 | Deterministic labellers and the monotone rule: any source raises, only the owner or a reviewer lowers | not started | GV9, GV10, GV61, GV62 |
| GV12 | The local model labeller: proposed raises off the guard path, measured on the team-memory benchmark | not started | GV11, GV13, GV45 |
| GV13 | The label review queue: disputed and proposed labels before a reviewer | not started | GV11 |
| GV14 | The three-way demonstration: no instruction, an instruction and the guard on a local model | not started | GV7, GV8, GV10, GV11, GV45 |
| GV15 | The model ladder: folded into card GV14's configuration as a list of models | folded into GV14 | GV14 |
| GV16 | Ask a team: evidence or one refusal, cited and labelled, as the asker | not started | GV1, GV10, GV34 |
| GV17 | The sentence gate: a measured prototype in the gateway, off by default, not a control | not started | GV11, GV36 |
| GV18 | Log segments: sealed by signed checkpoints, compressed, archived, under shred only | merged into post-dogfood as #355 (2026-12-23) | GV3 |
| GV19 | Snapshots: the projection saved at each seal; open replays the tail | merged into post-dogfood as #365 (2026-12-25) | GV18 |
| GV20 | The object store as an archive target (the fifth adapter cut) | backlog, optional | GV18 |
| GV21 | Postgres as deployed: three round trips a guard, a pooler, reconnection, one writer fenced by a lease, on the embedded server | merged into post-dogfood as #393 (2026-12-26) | GV2, GV3, GV6 |
| GV22 | Load and soak: seeded askers at a stated rate; a one-million-event log; admission control; overload never admits more | merged into post-dogfood as #378 (2026-12-26); the full soak and the million-event run are Backlog | GV2, GV6, GV7, GV18 |
| GV23 | Guard observability: per-stage spans and histograms, `engram guard stats` | merged into post-dogfood as #335 (2026-12-21) | GV1, GV2 |
| GV24 | The Govern console, Engram Govern alone (no page of a frozen product): the shell, the dashboards, view as, latency, withheld recall, the log, and the inspector's Govern screens; the rest in GV24b to GV24e | merged into post-dogfood as #388 (2026-12-26) | GV10, GV23 |
| GV25 | The fail-closed audit: injected faults never yield an ungoverned context; new mutants | not started | GV5, GV6, GV7, GV19, GV22, GV33, GV36 |
| GV26 | The threat model and the red-team rerun with the labellers; side-channel tests | not started | GV8, GV11, GV16, GV17, GV31 |
| GV27 | The local speech loop: microphone, guard, model, sentence gate, speech; no audio stored | not started | GV14, GV17, GV34, GV36 |
| GV28 | The spoken demonstration: the three-way demonstration aloud, with the added latency | not started | GV27, GV14 |
| GV29 | The pre-registration proposals: three arms, and H3 and H5 leaving the pilots for the lead | merged into post-dogfood as #367 (2026-12-25) | PC13, GV2, GV8 |
| GV30 | The record brought into line: README, deck facts, positioning, claims ledger, glossary, compliance pack | done, merged into post-dogfood as #397 (squash bd31b0e40, 2026-12-26), last of round 6 | GV29 and every card whose row it cites |

### The Govern plan revised, 2026-12-13

The same day, after four independent reviews (product, systems, security, research), the plan was revised in place and ADR 0073 records it; the plan's section 16 lists every change and the review it came from. Nothing in the revised plan is built, except card GV45, the team-memory benchmark, which is in build on its own branch (`gv45-team-memory-benchmark`). The open questions were closed on the lead's words of 2026-12-13; what only a person can do is listed in the plan's section 14. The rows above keep their goals as first written; each amended card's file carries a dated line saying what changed. The gate dates printed above this block (for example gate C on 20 December 2026) are superseded by the lead's words of 2026-12-13 (gates C on 3 January, D on 24 January and E on 14 February 2027); card PC12, placed after card PC11 merges, rewrites them (done by card PC12, under "Phases and gates" and in the block on the gates near the top of this file). This block changes no gate or date itself: card PC12 writes the gates' new conditions (gate C: the workload file and the open-loop latency table; gate D: the team's own questions through the guard daily, the ten-minute install rehearsed on a clean machine, card GV31's property on every route).

Amended on 2026-12-13: GV1, GV2, GV5 to GV8, GV10 to GV14, GV16 to GV19, GV21 to GV30; the Depends column of the table above is brought up to date. Card PC13 registers the experiments. Folded: GV15 into GV14. Backlog, optional (no gate, no line of work): GV20, the object store as an archive target, and GV48, the live run on a managed cloud database, both listed in `docs/tasks/backlog.md`. The feedback's "test storage on cloud" is answered by the design and by tests on this machine, and by a live cloud run only if a backlog card is done.

| Card | Goal | Status | Depends |
|------|------|--------|---------|
| GV31 | Noninterference stated and tested on every route, outside a declared list of fields | merged into post-dogfood as #342 (2026-12-21) | GV1 |
| GV32 | The governors governed: policy and membership changes in the hash chain, each decision naming the policy's sha256; its pull request 1, the schema change alone (schema version 3, migration 19) | merged into post-dogfood as #360 (2026-12-24), pull request 1 (the schema change); pull request 2 is card GV32b | GV9, GV1 |
| GV32b | The governors governed, the behaviour: card GV32's pull request 2 (policy and membership changes recorded, each decision naming the policy's sha256, the history on every surface) | merged into post-dogfood as #382 (2026-12-26) | GV32, GV4, GV23, GV31 |
| GV33 | The directory: group claims and a CSV or SCIM import mapped to memberships | not started | GV32, GV32b |
| GV34 | The audience: an answer cleared for everyone who will see or hear it | merged into post-dogfood as #386 (2026-12-26) | GV10 |
| GV34b | Why not, for an audience: why a guard naming an audience leaves an item out | not started (written 2026-12-25) | GV34 |
| GV35 | The guard before every model call: the AI SDK middleware, the kit and pi's recall | merged into post-dogfood as #385 (2026-12-26) | GV1, GV7 |
| GV36 | The gateway: its own command and package, an OpenAI-shaped endpoint that guards, tags, forwards and streams, in annotate or strict mode | merged into post-dogfood as #395 (2026-12-26); the added time to the first token is Backlog, for a quiet machine | GV1, GV7 |
| GV37 | Fill a team's memory: Markdown, Confluence and Slack channel exports as reviewed candidates | not started | GV11 |
| GV38 | Installed in ten minutes: one executable, `engram init govern`, the licence-closure check | not started | GV10, GV11, GV36 |
| GV39 | Ask for access: a request to a scope's reviewers that reveals nothing; optional break-glass with a review | not started | GV10, GV13, GV31 |
| GV40 | Bring your own retriever, after gate D | merged into post-dogfood as #343 (2026-12-23) | GV1, GV31 |
| GV41 | The Slack door for `team_ask`, after gate D, on recorded fixtures without a Slack app | not started | GV16, GV34 |
| GV42 | On behalf of: token exchange for an assistant, purpose bound, after gate D | not started | GV10, GV33 |
| GV43 | Tenant keys: an envelope key per tenant and a KMS interface, after gate D | not started | GV21 |
| GV44 | The backup, restore and failover drill on the embedded server, after gate D | not started | GV21, GV22 |
| GV45 | The team-memory benchmark with sensitivity labels | merged into post-dogfood as #324 (2026-12-13) | its own card |
| GV46 | The row-level-security baseline, model-free | merged into post-dogfood as #372 (2026-12-26) | GV45, GV5, GV10 |
| GV47 | Judge validity, automatic: the rule scorer, a second judge on 200 replies, disagreements counted | merged into post-dogfood as #345 (2026-12-23) | PC13 |
| GV48 | The live run on a managed cloud database | backlog, optional | GV21, GV2 |
| GV49 | Follow-ups: the open review points of GV3, GV23 and GV31, and small defects | merged into post-dogfood as #354 (2026-12-23) | GV3, GV23, GV31 |
| GV50 | Holistic improvements after the Govern round | merged into post-dogfood as #357 (2026-12-23) | GV49 |
| GV51 | The indexed guard's work grows with what changed | merged into post-dogfood as #368 (2026-12-25) | GV50, GV6 |
| GV52 | Round 4 follow-ups: the open review points of round 4, triaged | merged into post-dogfood as #358 (2026-12-24) | GV4, GV5, GV9, GV18, GV40, GV47, GV49, PC14, PC15 |
| GV53 | Round 5 follow-ups: timing parity in the invariants, the review points left, the data-gated rows rerun, the status lines | merged into post-dogfood as #374 (2026-12-26) | GV6, GV7, GV8, GV10, GV19, GV29, GV32, GV51, GV52, PC20 |
| GV54 | Round 5's remaining points: the cut under Postgres's idle limit, and eighteen smaller ones | not started (a stub written 2026-12-25) | GV53 |
| GV55 | The Postgres worker's answers cannot shift by one: a late wake slept through, each answer numbered, a slip closes the handle; merges ahead of GV21 | merged into post-dogfood as #375 (2026-12-26) | none |
| GV56 | A guarded prompt's costs outside its deadline: a long prompt's seeks, the sweeps before it, and four smaller points | not started (a stub written 2026-12-26) | GV35 |
| GV59 | Everything Engram does, measured and made as fast as it can be, under half a second wherever that is possible: every command, route, tool, page and background task on one list with a budget; six parts, GV59a to GV59f | in progress (the lead, 2026-12-26): GV59a to GV59d merged into post-dogfood (#405, #407, #410, #411, #413, #415 to #419) but for the totals of the log's pages, GV59d4m, on its own branch; GV59e and GV59f open | every card of round 6 |
| GV57 | The harness tests stop waiting on the shared test server's checkpoints: a server of their own | merged into post-dogfood as #381 (2026-12-26) | GV55, GV53 |
| GV58 | A Postgres server that does not sync (fsync or full_page_writes off) is not called durable: read back, and warned of by doctor, engram_doctor and GET /viewer | merged into post-dogfood as #396 (2026-12-26) | GV57 |
| GV61 | An item records every label demand its words must satisfy: the schema half, its reading, and the index | not started (written 2026-12-26; its guard-path proof done) | GV10, GV59, GV62 |
| GV62 | A version keeps the label it does not state, and a close never changes whose words they are | merged into post-dogfood as #391 (2026-12-26) | GV9, GV10 |
| GV63 | The memory tag's defusing in time that grows with the text: one scan for the pi path, the AI SDK and the gateway, its output unchanged; and a survey of every pattern's growth | merged into post-dogfood as #384 (2026-12-26) | none |
| GV64 | The owner's rule for labels: who may change one, and what an item in another's place takes | built on branch gv64-round6, reviewed, not merged (2026-12-26); card GV11 takes it | GV62 |
| GV65 | A padded command cannot outlast the hook: one budget of counted work for the whole check, a block with its reason past it, no other host asked, the hook answering before the log, and a second process that refuses when the check is held up | merged into post-dogfood as #390 (2026-12-26) | none |
| GV66 | Patterns whose work grows faster than the text a caller or a model writes: a request that could hold the server for minutes, and the rest of card GV63's survey | built on gv66-round8, in review (2027-01-02) | GV63, GV65 |
| GV67 | A guard finds what an ordinary question asks about, on every surface, without a flag | done on branch, awaiting review (written 2026-12-26 from round 6's closing walk; moved forward 2026-12-28, since the default search is also why the guard misses its level, and built before card GV59's baseline at the lead's word) | GV5 |
| GV68 | A cut of a long log is made in parts, so its memory does not grow with the log: a first rollup of a few hundred thousand read events fails today | done on branch gv68-round7 (2026-12-28), its review's findings fixed, awaiting merge; the million-event case passes | GV18, GV22 |
| GV69 | An erasure always ends with its report: what is erased and what is left are said whatever fails after it, a later run names what an earlier one left, and its receipt covers both | built on branch gv69-round7 (2026-12-28), its review's findings fixed, awaiting merge | E9.7, E9.14, TW16 |
| GV70 | Spellings of a guarded path the harness hook let through: Windows' other names of a file, a drive a command names for itself, a value worked on before it is used, and the CLI run by a bare file name from its own folder | merged into post-dogfood as #409 (2026-12-29) | HOOK2, GV65, GV59 |
| GV71 | An outside edit survives an erasure's purge under shredding too: the opener's sealing wrapper forwards the store's conditional delete, and no wrapper of a store may drop an optional method unsaid | merged into post-dogfood as #408 (2026-12-29) | CDEL, E9.13, OKP |
| GV72 | Text a database cannot take puts nobody out of service, and makes no two people one: ids refused at the door, nesting limited, one store record refused alone, older logs upgraded, exported and erased | merged into post-dogfood as #414 (2026-12-30) | GV59 |
| GV73 | A request is closed by a decision on its own item, and by nothing else: an item that names it as its source closes nothing and is told nothing | built on branch gv73-round8 (2027-01-02), with card GV54's items 8, 20, 21 and 22; awaiting review | GV59d2 |
| PC12 | The gates re-arranged (C on 3 January, D on 24 January, E on 14 February 2027), the paid runs last, and interim results on free endpoints registered before them | merged into post-dogfood as #322 (2026-12-13) | PC11 |
| PC13 | The experiments registered: the evaluation plan's arms, the statistics changes and the audit, in the pre-registration | merged into post-dogfood as #330 (2026-12-14) | PC11, PC12 |
| PC14 | The instruction arm on every H4 model: C4 on the first 300 of H4's draw, paired with enforcement, and figure F2 | merged into post-dogfood as #346 (2026-12-23) | PC13, PC6, PC18 |
| PC15 | Guard models on the path: three guards and an output filter on H1's items, deciding from the policy and the items, and their latency harness | merged into post-dogfood as #351 (2026-12-23) | PC13, PC5, PC18 |
| PC16 | The deadline curve: recall at k on padded stores, the model arm only where recall moves | not started | PC13, GV2, GV5, GV7, GV14, PC18 |
| PC17 | The ablations, each mechanism off in turn, and the filter-after-rank build, test-only | merged into post-dogfood as #379 (2026-12-26); its latency half is Backlog, for a quiet machine | PC13, GV2, GV3, GV5, GV6, GV7, GV10 |
| PC18 | The analyses on the cluster bootstrap: the tables wired to it, Holm over H1, H2 and H4, H2's co-primary on GateMem, the residual leaks by attack family; merged before any interim run | merged into post-dogfood as #341 (2026-12-21) | PC13 |
| PC19 | The paid window's configs and caps in the registered run order, the programme cap and the arms' interim copies | not started | PC13, PC18, PC14, PC15, PC16 and the other harness cards it caps |
| PC20 | The registration corrected before the interim tag: six episodes at alpha over two for H1 and H2, the tag's hash coverage stated once, and the no-verdict rule registered in H2 (the lead's approval of 2026-12-24); the freeze and the tag not made | merged into post-dogfood as #359 (2026-12-24) | PC13, PC18 |
| PC21 | The label audits closed on the lead's word, each worded as it was made; the interim tag and freeze dropped, the tables running with none and saying so, the freeze kept for `prereg-v1` | done on branch pc21-round8 (2027-01-02) | PC13, PC18, GV45 |

### Card prompt template

    You are implementing task card {ID} in the Engram repository. Read AGENTS.md first.
    Goal: {goal}
    Files you may touch: {files}
    Depends on (already merged): {depends}
    Acceptance: run `{acceptance}`; it must pass. Do not modify the acceptance test.
    Out of scope: anything in another package; schema changes unless the card says so.
    Start by proposing a plan. Keep the diff under 400 lines. Add tests for new core functions.

## Dependency map

The critical path to the first result is `E0.2 → E0.3 → E1.1 → E1.2 → A1 → E2.2 and E2.3 → B3 and B4 → X1 → X2 and X3 → X4`. Everything on it is on the research track and is scheduled with slack of at least one week before Gate C. The product track joins the critical path only at Gate D, through E9.5's violation report.

| If this slips                          | Then this waits                     | Slack   | Mitigation                                                                           |
|----------------------------------------|-------------------------------------|---------|--------------------------------------------------------------------------------------|
| A1 Mem0 adapter                        | E2.2, E2.3, B3, B4, everything in X | 1 week  | Files adapter stands in for Mem0 until A1 lands; policy tests run on files           |
| A2 Letta adapter                       | X6 (two-store frontier), H4         | 5 weeks | Gate B response: files plus Mem0 as the two paradigms                                |
| B1 or B2 pins                          | B3, B4, X1                          | 3 weeks | Vendor task files; if a harness breaks, re-implement the probe format from the paper |
| Primary provider access or rate limits | X2 onward                           | 2 weeks | Second provider becomes primary; caching makes the swap a config change              |
| L3 model-based lints                   | L4, X10                             | 2 weeks | Deterministic lints alone for H3; model-based reported as pilot                      |
| D2 induction                           | D3, X11, H5                         | 1 week  | Use the simplest published method; H5 on tau2 only                                   |
| Hosted model access                    | X7, X8                              | none    | Report frontier on local plus one hosted; state as limitation                        |
| B10 cassette proxy                     | B7, B11, D3, X7 (MERIT), X11        | 2 weeks | Nothing to absorb, so it is built first; MERIT and tau2 are run offline only until it lands |
| B11 tau2 spike                         | D3's oracle, X11, H5                | 2 weeks | If tau2 cannot be routed through the proxy unmodified, H5 runs on the repository task set and the limit is stated |
| E2.8 policy schema PR                  | E2.9, E2.10, E2.11, X14             | 1 week  | It is small and schema-only (ADRs 0039 and 0040 are accepted); the guards are built behind it on a branch |
| The arms' registration (R2)            | L7, X14 results entering the thesis | none    | The engineering lands and runs offline; the numbers stay out of the thesis until registered |

## Effort budget

Four members at about 16 hours per week for 26 weeks, roughly 52 full-time-equivalent weeks in total, of which about 44 are plannable after holidays and exams. Estimates below assume coding-agent leverage on boilerplate at about half the hand-written cost, and none on experiment design, statistics, annotation or writing. Re-estimate at Gate B from actual card completion times.

| Workstream               | Cards         | FTE-weeks | Owner                |
|--------------------------|---------------|-----------|----------------------|
| Contracts and schema     | E0.1 to E0.5  | 2.0       | Lead, B              |
| Event log and items      | E1.1 to E1.3  | 2.5       | Lead                 |
| Adapters and conformance | A1 to A4      | 4.0       | A                    |
| Policy engine            | E2.1 to E2.5  | 4.0       | Lead, C              |
| Lints and seeded faults  | L1 to L4      | 3.5       | C                    |
| Benchmark harnesses      | B1 to B9      | 5.0       | A                    |
| Experiments and analysis | R1, X1 to X13 | 9.0       | Lead, A, C           |
| Procedural module        | D1 to D4      | 3.0       | C                    |
| Surfaces                 | E8.1 to E8.10 | 5.0       | B                    |
| Profiles and dogfood     | E9.1 to E9.7  | 3.0       | B                    |
| Writing, paper, defense  | n/a           | 5.0       | All, Lead integrates |
| **Total**                |               | **46.0**  |                      |

Gap of about two FTE-weeks against 44 plannable. Kill list items 1 and 2 (D4 and E9.7) are worth about 1.5 together; item 3 (B9) is 0.5. The base case closes the gap without touching anything the thesis needs.

**The absorb plan's cost (2026-11-21).** At this budget's rates (a small card 0.25, a medium 0.5, a large 1.0 FTE-week) the thirty pull requests come to 16.5 FTE-weeks: 12.5 on the research lane (cards 1 to 23 of `docs/tasks/absorb-plan.md`) and 4.0 on the product lane (cards 24 to 30). Cards B7 and D1 to D3 are already in the table above (about 3.0), so the net addition is about 13.5.

| Absorb plan stage | Cards | FTE-weeks |
|---|---|---|
| Before the tag (W8) | R2, R3, E2.7, A5, E1.4 | 1.5 |
| Research spine (W9 to W14) | B10, X15, R4, E1.5, B7, B11, D1, E2.8, E2.9, E2.10, L5, L6, D2, D3, E2.11, E1.6, L7, X14 | 11.0 |
| Product lane (W15 to W18) | E2.13, E8.11, E9.8, E2.12, E8.12, E8.13, E8.14 | 4.0 |
| **Total** | 30 | **16.5** |

The table above has no room for that at its original rates. The plan rests on the pace observed so far, not on the estimate: by 21 November, the end of W7, the engineering of cards the week plan places in W11 to W15 is merged (E2.4, E8.9, L2, L3, L4, E9.4), with E9.7 from the kill list. That pace is not measured in FTE-weeks anywhere, so it is an observation and not a rate. Re-estimate at Gate C from the absorb cards merged by then; if fewer than seven of the nine cards placed before Gate C are merged, the product lane is cut first, in the order the kill list gives.

**The second absorb plan's cost (2026-11-25).** At the same rates the thirty come to 15.0 FTE-weeks: 8.5 on the research lane and 6.5 on the product lane; D4 and E8.8 were already counted in the tables above (about 1.0). As with the first plan, the estimate rests on the observed pace. If H1, H2 or H3 need the team, the second plan's product lane is cut first, last card first (E9.16, E9.15, E2.20, E8.8, E9.14, E2.19, E9.13, E8.17, E9.12, E9.11, E9.10), then its research lane in the same order; E0.6, E0.7, E1.7 and E2.15 are never cut, since they guard rule 16, determinism, erasure and Gate D's dogfood.

## Compute and data budget

- **Pilots (ADR 0054).** What the thesis runs: M1 on its pinned endpoint (since card PC10, 2026-12-07, DeepSeek V4 Flash on `deepinfra/fp8`, with GLM-5.3 its registered fallback; V4 Pro on Wafer's 4-bit `wafer/us` until then), `openai/gpt-6.1-terra` as both judges and H5's simulator, B1's GPT-5.4, Muse Spark 1.3 and two free models (card PC2's roster), under 250 billed dollars in all, with the cumulative caps of card PC3 (the pre-registration, "The pilot programme (ADR 0054)"). The bullets below are the confirmatory design's, which is not run.
- **Models.** Three hosted models from different providers, fixed in the pre-registration: M1 DeepSeek v4 pro, M2 GLM 5.3 Flash, M3 Mistral Large 4, all through OpenRouter (the lead's choice, 2026-11-20); M1 DeepSeek V4 Flash since the lead's decision of 2026-12-07 (card PC10). The primary carries every sweep (X2, X3, X6, X10, X11, lint evaluation); the second and third run a fixed subset per benchmark (about 100 GateMem probes, 100 MPBench attacks, 200 LongMemEval questions, 50 MERIT tasks, at three conditions and two presets). Order of magnitude: low thousands of dollars across all three with caching (1,165.63 to 5,235.28 dollars for every registered run as decided, `research/results/h2-cost-table.json`); each run's ceiling is 1.25 times its high estimate, per provider, in the ledger dollars the runner meters at pi-ai's catalogue prices (item 3), and a programme-wide cap equal to the API credit held, in billed dollars, bounds them all (item 59; the pre-registration's Models section).
- **Optional seeded arm.** If the lab can serve an open-weights model, one seeded run of X2 and X6 gives bit-exact reproduction. It is an addition to the protocol, never a dependency; no card blocks on it.
- **Caching.** Every model call keyed on (benchmark item, condition, preset, store, seed). A re-run with the same config makes zero new calls. This is X1's acceptance test and the single largest cost control.
- **Data.** Benchmark data from pinned upstream commits, vendored. Seeded faults generated by L2 from benchmark memory states. Dogfood data stays on members' machines; only aggregate violation counts enter the repository.
- **Storage.** Event logs and caches committed as compressed fixtures for the local-model runs so X13 works offline. The hosted runs' cassettes, about 0.9 to 2 GB for H1, are deposited on Zenodo with a fetch script that checks each by sha256, so reviewers can regenerate tables without credentials (item 27, ADR 0036).

## Conventions and definition of done

    # AGENTS.md (also CLAUDE.md)

    ## What this is
    Engram governs what agents remember: a control plane above memory stores.
    Part I of the thesis depends on packages/core, adapters/, bench/ and experiments/. Treat those as load-bearing.

    ## Commands
    uv sync && pnpm install      # once
    make test                    # unit, conformance on fakes, replay-from-events
    make api                     # regenerate OpenAPI and both clients after any route change
    make bench BENCH=gatemem     # run one harness on the fixture subset
    engram doctor                # db, adapters, provider keys, benchmark pins

    ## Rules
    1. Logic lives in packages/core and adapters/. Surfaces (cli, mcp, ui) only call the client.
    2. Schema changes: edit schema.py, bump schema_version, migration, make api, fixtures. One PR.
    3. Reads and writes to any store go through Plane.read and Plane.write. Never call an adapter directly outside tests.
    4. Every policy decision emits an event with a reason and policy_id. A decision without an event is a bug.
    5. Every sampled model call takes a seed from the experiment config. No unseeded randomness in bench/ or experiments/.
    6. No result is real unless experiments/scripts/<name>.py regenerates it from configs/ into results/.
    7. Benchmark harnesses are pinned to a commit in bench/PINS.md. Never update a pin mid-experiment.
    8. PRs under 400 changed lines. One card per PR. Title = card id + goal.
    9. New dependency = one line in docs/deps.md with reason and license.
    10. Dogfood content never leaves the member's machine; only aggregates are committed.

    ## Definition of done for a card
    - acceptance command passes locally and in CI
    - make test passes
    - an event log excerpt or fixture demonstrating the change is in the PR description
    - AGENTS.md updated if a rule or command changed

**Cadence.** Monday: cards assigned for the week, dependencies checked. Wednesday: thirty-minute unblock. Friday: demo from a recorded workload or a results table; nothing merges without one. Supervisor check-ins at each gate plus week 23 for the full draft.

**Disclosure.** The methods chapter states that implementation used coding agents under these conventions, that experiment code and analysis were hand-reviewed, and that every generated component carries tests.

## Writing schedule

| Chapter                                         | Draft by | Depends on                 | Owner   |
|-------------------------------------------------|----------|----------------------------|---------|
| 3\. The Engram plane                            | W19      | Gate B artifacts           | Lead    |
| 4\. Enforcement versus instruction              | W19      | X4                         | Lead    |
| 5\. The governance frontier                     | W20      | X9                         | Lead, A |
| 6\. Lints and recovery                          | W20      | X10, L4                    | C       |
| 7\. Governed procedural memory                  | W21      | X11                        | C       |
| 8\. Applications and dogfood                    | W21      | E9.5                       | B       |
| 2\. Related work                                | W22      | gap table                  | A       |
| 1, 9, 10. Introduction, limitations, conclusion | W23      | all                        | Lead    |
| Workshop paper (chapters 4 to 6 compressed)     | W24      | supervisor pass            | Lead    |
| Defense deck                                    | W24      | inspector screens, figures | B       |

## Risk triggers and the kill list

| Risk                                  | Trigger            | Pre-decided response                                                       |
|---------------------------------------|--------------------|----------------------------------------------------------------------------|
| Enforcement does not beat instruction | Gate C             | Pivot to failure characterisation; keep plane; reallocate X7 and X8 to X12. Void since 2026-12-01: a pilot decides nothing, and Gate C has no pivot (the lead's answer 1) |
| Letta adapter unstable                | Gate B             | Files plus Mem0 as the two paradigms; limitation stated                    |
| Benchmark harness churn               | Any upstream break | Pins and vendored task files; re-implement probe format if needed          |
| Model-based lint variance above bound (a standard deviation across seeds above 0.05 on precision or recall, for any lint; item 43) | L3 pilot | The deterministic tier becomes H3's primary test and the model tier is reported as secondary, a rule registered before any pilot data (item 58, the lead's answer of 2026-11-21). In the confirmatory design only: within H3's pilot the spread is reported and decides nothing |
| API spend hits ceiling                | During X6 to X8    | Stop; report the completed subset; the primary model carries the frontier. X6 to X8 are not run since ADR 0054; for the pilots, the next row |
| A run reaches its own ceiling (1.25 times its high estimate in ledger dollars; item 3) or the programme-wide cap (the API credit held; item 59) | Any live run | H1 pauses and is never reported as a completed subset: the lead decides whether to raise the ceiling and resume with `RESUME=1`. A run that would cross the programme cap, in billed dollars, pauses, and the lead decides whether to resume; until the runner checks the cap, the operator reads OpenRouter's credit balance at least every two hours and stops every shard below one session's cost per running shard plus 10 percent. For the pilots (card X22, card PC3): a run that reaches its pilot's cumulative cap or `ENGRAM_SPEND_CAP_USD` pauses with its sessions kept, and the lead decides whether to raise the cap and resume with `RESUME=1`; an earlier pilot cannot resume once a later one has spent |
| M1 ignores reasoning off at `deepinfra/fp8` | The smoke run's ledger, before H1's pilot | The lead decides before H1's sessions; at that cost every pilot's high estimate grows, and each cumulative cap pauses its pilot (`research/results/h1-pilot-design.json`, `sensitivities`; card PC5) |
| A free endpoint fails or rate limits mid-run | H4's pilot | A `failure` entry; the model's column is reported as incomplete, never dropped (card PC6) |
| Member unavailable two weeks          | Any time           | Owner column reassigns; kill list in order                                 |
| Name collision                        | W1 check           | Fallbacks: Trace, Keep                                                     |

### Kill list, in order

Rewritten on 2026-12-03: item 26's draft of 2026-11-21 (`docs/log/2026-11-21-answers-decision-kill-list-draft.md`) accepted as drafted by card LD3, the orchestrating session under the lead's instruction of that day ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"), with the items already done marked done.

1.  B9 MemoryAgentBench forgetting split. Withdrawn from this thesis on 2026-12-03 (card LD3, decision 4).
2.  E8.10 diff view and inspector polish. In review on 2026-12-03.
3.  D4 procedural drift detection (keep admission by replay). Last, because Distill is a core sell. Done (#151).

Gate D's fail response stays "items 1 and 2, then 3" over this numbering, as drafted. Gate C's undecided branch cuts nothing: the programme continues as planned (item 10).

The list before 2026-12-03, kept as the record: 1. E9.7 twin offboarding automation (keep the scope split), done; 2. B9 MemoryAgentBench forgetting split, withdrawn; 3. E8.9 simulator beyond the CLI, done; 4. E8.10 diff view and inspector polish; 5. D4 procedural drift detection, done (#151).

**Never cut:** E0, E1, A1, A3, A4, E2.1 to E2.3, E2.5, L1, L2, L4, B1 to B6, D1 to D3, R1, X1 to X6, X9, X10, X11, X13. From the absorb plan: R2, R3, E2.7, A5, E1.4, B10 and B11 (H5 cannot run without the last two).

**The absorb plan's cut order** (2026-11-21), applied before the list above is touched, last card first: E8.14, E8.13, E8.12, E2.12, E9.8, E8.11, E2.13 (the product lane), then L7, E1.5, X15, R4, L6, L5, X14, E1.6. The content guards (E2.8 to E2.10) and the trust floors (E2.11) are cut only together with X14, since a guard that is not measured is not reported.

## Appendix: deferred items

Out of scope for the degree, listed so they are not forgotten when the company starts.

- **Legal and consent design for workplace twins.** Deferred by decision. The scope split and grants exist as mechanisms; the policy work (what an employer may grant itself, deletion proofs, regional rules) is the first post-degree workstream. On 2026-12-05 ADR 0063 (decision 13) lifted the deferral for mechanisms only: purpose binding (card TW20), the leaver's lifecycle (TW28) and the deployment pack (TW33). The legal work itself stays deferred.
- **Third and fourth adapters.** Zep via Graphiti, LangGraph Store, Redis Agent Memory Server. Engineering against the conformance suite.
- **Enterprise features.** SSO, retention proofs, on-premises deployment, key custody for signed event logs.
- **Procedural memory beyond the gate.** Co-evolution of skills with the policy, as the literature now does; adopt rather than invent.
- **Harness-native plugins.** A Claude Code plugin and a Codex configuration that route memory reads and writes through the plane by default, reusing the Inquest adapter work.

Prepared 2 October 2026. Companion: the Engram proposal, which holds the gap analysis, hypotheses, evaluation protocol and sources.


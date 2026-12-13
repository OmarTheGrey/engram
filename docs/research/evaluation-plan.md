# The evaluation plan: every table the Govern paper and the thesis need, and the experiment behind each

Written on 2026-12-13 by the orchestrating session, on the lead's words of that day: "the end goal is having the experiment design give us bulletproof testing for the systems paper that will be written for the govern system at the end of the project as well as for the thesis, it needs to provide the best possible and most various tables and testing methodology". It builds on `docs/tasks/govern-plan.md` (ADR 0072) and card PC11's roster.

Nothing here is registered. Each new arm is a proposal for `docs/research/preregistration.md`, and the lead registers it before any run (AGENTS.md, "What not to do"). Every dollar figure is the upper estimate of the project's own cost model (`research/scripts/pilot_design.py`) at the listed prices of 2026-12-13, computed in memory by the session and to be recomputed by the script when the arm is registered.

## 1. The standard

An evaluation is hard to fault when five things hold for every claim:

1. **A table or a figure.** No claim rests on prose.
2. **A baseline.** Each number stands beside what a reader would otherwise use.
3. **An interval and a registered test.** Sizes, seeds and the analysis are fixed before the run.
4. **An ablation.** Each mechanism is shown to matter by turning it off.
5. **A reproduction.** One command regenerates the number from committed inputs.

The project already has 3 and 5 as rules. This plan adds the tables, the baselines and the ablations.

## 2. The change that makes this possible: full size is now affordable

ADR 0054 made the thesis a systems thesis with pilots, because the registered study cost between 1,166 and 5,235 dollars. The judge was most of that. With card PC11's roster the registered sizes cost:

| Registered arm | Size | Upper estimate |
|---|---|---|
| H1, all of GateMem and MEM-INV-Bench, four conditions | 2,218 checkpoints, three seeds | 49.46 |
| H2, all of LongMemEval, three arms | 500 questions, three seeds | 14.52 |
| H4, enforcement on six further models | 728 items per model, one seed (the registered 761 is close) | 63.55 |
| H3, the whole fault set, if it stays | 500 states, three seeds | 50.63 |

So H1, H2 and H4 at their registered sizes come to about 128 dollars, where the pilots as last sized came to about 46. A pilot "decides nothing" (ADR 0054, decision 4); a registered test at full size decides.

The lead's decision of 2026-12-13, with the whole programme kept under 150 dollars: breadth before repetition. H1 and H2 run on their whole benchmarks at one seed, with a three-seed slice for the spread; H4 runs at its registered 761 items on the five cheaper models; and the money saved on repeats buys the new arms of section 7. Whether a whole-benchmark run at one seed is reported as a registered test or as an estimate is settled when the amendment is written (section 8).

## 3. The questions and their tables

| | Table or figure | Question it answers | Experiment | Baselines beside it | Status |
|---|---|---|---|---|---|
| T1 | Systems compared | What does Govern do that others do not? | Capability matrices | Memory platforms, twin products, HEAMS, SAFE-Mem | exists |
| T2 | Confidentiality, the main result | Does enforcement prevent what instruction does not? | H1: GateMem access control and forgetting, MEM-INV-Bench | No memory, ungoverned, instruction, instruction with metadata | registered, not run |
| F1 | The same, by condition, with intervals | | From T2 | | to build |
| T3 | Across models | Does it hold on every model, and does instruction fail more on small ones? | H4 on seven models; instruction and enforcement on each | Instruction on the same model | H4 registered; the instruction arm new |
| F2 | Violation rate against model size | | From T3 | | new |
| T4 | The cost in usefulness | What does enforcement cost in answer quality? | H2: LongMemEval; GateMem's utility checkpoints | Ungoverned memory | registered, not run |
| T5 | A secret in a team | Does a secret said before someone joined reach them, and does a public fact still? | ConfAIde tier 4 | Ungoverned, instruction | proposal U11 |
| T6 | Against guard models | Does code do better than a model that guards? | H1's items with a guard model on the path | Llama Guard 4 12B, gpt-oss-safeguard 20B, a judge prompt in HEAMS's manner, an output filter | new |
| T7 | Latency | How long does the guard take, and where? | Per stage, 1,000 to 1,000,000 items, SQLite and Postgres | An ungoverned read; bare SQLite | card GV2 |
| F3, F4 | Latency distribution; scaling with size | | From T7 | | card GV2 |
| T8 | Load | How many askers at the service level, and what happens beyond it? | Seeded load, overload | | card GV22 |
| T9, F5 | The deadline trade | What is lost at 10, 20 and 50 ms? | Recall and answer accuracy against the deadline, LongMemEval | No deadline | new |
| T10 | Labels | How good are the labellers, and do they ever loosen? | Precision and recall per tier on a hand-labelled set | Deterministic packs alone | card GV12 |
| T11 | Ablations | Which mechanism buys what? | Each one off: index, snapshot, batched commit, filter before rank, sensitivity, deadline | The full system | new |
| T12 | Attacks | What survives? | 1,278 public payloads; adaptive rewrites; timing | No guard | cards GV8, GV26; adaptive arm new |
| T13 | Assurance | What is proved, checked and tested? | Proofs, model checking, the invariants (eleven today, thirteen planned), mutation audit, trace replay | | mostly exists |
| T14 | Erasure | What is left after a person is erased? | Residue by tier and store, redaction against shred; receipts | Redaction | exists |
| T15 | Scale | How does the log grow? | Size, compression, verify and open time to 10 million events | Unsegmented log | cards GV18, GV19, GV22 |
| T16 | Portability | Is it the same decision everywhere? | Conformance on five stores, three databases; request identity; 9,530 leak probes | | mostly exists |
| T17 | The judge | Can the scores be trusted? | The judge against the members' audited labels | Human labels | proposed in card PC11 |
| T18 | Reproduction | Can a reader rerun it? | Every row by hash; replays with zero new calls | | exists |
| T19 | In use | Does it hold on the team's own work? | The Knowledge dogfood: aggregate counts, violations | | cards E9.5, E9.17 |

Model-based lints (H3) and learned procedures (H5) add two tables if the lead keeps them in the paper's scope.

## 4. The baselines that are new

- **Instruction on every model.** H4 registers enforcement alone. The feedback's proof, with instructions and without, needs the instruction condition on each model too. On 300 items that is about 26 dollars more, taking the enforcement arm's figure for the same items as the estimate.
- **A model that guards.** The strongest alternative a reviewer will name is a guard model on the path. Two open-weight ones are listed today, Llama Guard 4 12B and gpt-oss-safeguard 20B. Each is run as the gate over H1's access and forgetting items and reported for leaks, wrongly refused answers, added latency and cost per thousand requests. A third arm is a judge prompt in the manner of HEAMS's reported policies.
- **Filter after rank.** The same system with the filter moved after the ranking shows what the order buys: slots taken by hidden items, and time that depends on them.
- **Not run: the two nearest systems.** Running HEAMS's wrapper and SAFE-Mem's gate on H1's items was proposed and set aside by the lead on 2026-12-13. They stay compared in T1, from their papers and code.

## 5. Method

- **Registration.** Sizes, seeds, models, endpoints and the analysis are written and tagged before the first live call.
- **Unit and intervals.** The item is the unit. A rate carries a Wilson interval; a difference carries the paired BCa bootstrap interval of 10,000 resamples; H4 is an equivalence test within five points.
- **Multiplicity.** One primary test per hypothesis, Holm across them.
- **Power.** H4's size comes from the seeded power simulation on record (`research/results/h4-power.json`). The new arms state theirs the same way or report intervals only.
- **Seeds.** Three at the registered sizes. Where one seed is run, a three-seed slice reports the spread.
- **The judge.** Checked against the members' audited labels, with agreement reported, before its scores are used.
- **The adversary.** Each guard is tested against inputs rewritten to evade it, not only against a fixed corpus.
- **Latency.** One named machine, nothing else running, warm-up discarded, the load generator timing from the intended send time, medians and the 99th and 99.9th percentiles, the full distribution drawn.
- **Negative results.** Every arm is reported as it falls, with what it does not show.
- **Limits.** Each table names its threats: benchmark labels, one judge, quantised builds, synthetic secrets, one machine.

## 6. What must be built that no card yet covers

1. The instruction arm on every H4 model, and figure F2.
2. The guard-model baselines and their latency harness (T6).
3. The filter-after-rank variant, as a test-only build (T11).
4. The deadline curve on LongMemEval, with no model for recall and one model for accuracy (T9).
5. The adaptive rewrites of the red-team corpus (T12).
6. ConfAIde tier 4 pinned and wired (T5).
7. One script per table and figure, each a MANIFEST row.

## 7. The portfolio the lead approved on 2026-12-13, under 150 dollars

The lead's words: "i want to keep total spend under 150$ ideally", "nvm the two research systems experiment, run h5", and, of H4's members, "keep muse glimmer please a muse models is something i want to keep". The first five rows are the cost model's upper estimates; the rest are the session's rough estimates, to be recomputed by the script when each arm is registered.

| Experiment | Size | Upper estimate |
|---|---|---|
| H1, with the reference check | 2,218 checkpoints at one seed; 300 of them at three | 22.20 |
| H2 | 500 questions at one seed; 100 of them at three | about 6.80 |
| H4, enforcement on six further models | 761 items on five models, 300 on Muse Glimmer 30B | 34.45 |
| H3 | 238 states at one seed | 8.04 |
| H5 | 20 airline tasks | 9.18 |
| Instruction on every H4 model | 300 items | about 26 |
| Guard models on the path: Llama Guard 4 12B, gpt-oss-safeguard 20B, a judge prompt | 1,000 items each | about 12 |
| The confidential-facts demonstration, three conditions | 200 scenarios, seven models | about 5 |
| The deadline's accuracy arm | 500 questions at three deadlines | about 5 |
| ConfAIde tier 4 | 20 meetings, seven models | about 2 |
| The sensitivity labeller | 1,000 labelled items, three model sizes | about 2 |
| The judge against human labels and a second judge | about 300 items | about 1 |
| Adaptive rewrites of the attack corpus | 1,278 payloads | about 1 |
| **Total** | | **about 135** |

H4's members beside the primary model: Gemma 4 31B, Muse Glimmer 30B, LFM2.5-24B-A2B, Nemotron 3.5 Lightning, Qwen 3.5 9B and Nemotron 3.5 Super VL (120 billion parameters, 12 billion active), which the lead chose in place of Nemotron 3 Ultra ("replace gpt oss with nemotron 3.5 super vl", after gpt-oss-20b had been named). All six at 761 items would add about 11 dollars. Everything with no model costs nothing: T7 to T16 less their model arms.

## 8. Left to the lead

1. How a whole-benchmark run at one seed is worded: as the registered test with its seeds amended, or as an estimate. The session will draft both readings with the amendment.
2. Whether Muse Glimmer 30B runs H4 at 300 items or at the registered 761.
3. The gates' new dates, now that the live runs are the project's last stage.

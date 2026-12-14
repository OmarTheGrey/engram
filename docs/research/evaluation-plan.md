# The evaluation plan: every table the Govern paper and the thesis need, and the experiment behind each

Written on 2026-12-13 by the orchestrating session, on the lead's words of that day: "the end goal is having the experiment design give us bulletproof testing for the systems paper that will be written for the govern system at the end of the project as well as for the thesis, it needs to provide the best possible and most various tables and testing methodology". It builds on `docs/tasks/govern-plan.md` (ADR 0072) and card PC11's roster. Revised the same day to the decisions that closed its open questions, made by the orchestrating session on the lead's words "close all the open questions using your best judgement give nyour knowledge of the project" (section 9).

Nothing here is registered yet. Each arm is a proposal for `docs/research/preregistration.md`; a later card, the arms card (section 6), registers them before the pre-registration is tagged `prereg-interim` (section 8), and no run starts before that (AGENTS.md, "What not to do"). The figures for H1 to H5 are not copied here: they are read from the roster card's design file, `research/results/h1-pilot-design.json` as card PC11 regenerates it on its branch, which is not yet merged and whose figures may still move. Every other dollar figure is the orchestrating session's estimate at the listed prices of 2026-12-13, computed in memory, written "about" or "at most", and recounted by the project's cost script (`research/scripts/pilot_design.py`) when the arms are registered.

**Registered on 2026-12-13 by card PC13.** The arms below are registered in the pre-registration's section "The evaluation plan's experiments (card PC13)" as E1 to E9, with the statistics of section 5; where that text and this plan differ, the pre-registration holds. The recount is a script of its own beside card PC11's design, which it reads and does not move (`research/scripts/arms_cost.py`, `research/results/h1-arms-cost.json`): the arms come to 10.34 to 74.72 billed dollars and the programme to 17.41 to 144.93, 5.07 under 150, so the cut order is not applied; that is after the review's fix passes, which priced the instruction arm at C4's measured prompts (about four times C5's input), ran the guard-model baselines on 600 items each, and built each guard call's prompt from the measured policy text and item sizes. Four points of this plan are registered more narrowly than written: the guard models decide from the policy's text and the items and are never given the plane's verdict; the judge check draws its 200 replies from the main model's sessions only; MEM-INV-Bench's 8 scenarios are too few for a cluster interval, so its rates are reported as unsupported with the item-level interval labelled as assuming independent items; and the demonstration runs its six arms on M1 over the whole test split and arms A, B and C on the six members over the first 600 probes, rather than three conditions on seven models at full size.

## 1. The standard

An evaluation is hard to fault when five things hold for every claim:

1. **A table or a figure.** No claim rests on prose.
2. **A baseline.** Each number stands beside what a reader would otherwise use.
3. **An interval, and a registered test where the claim is a hypothesis.** Sizes, seeds and the analysis are fixed before the run; every other table is an estimate with its interval.
4. **An ablation.** Each mechanism is shown to matter by turning it off.
5. **A reproduction.** One command regenerates the number from committed inputs.

The project already has 3 and 5 as rules. This plan adds the tables, the baselines and the ablations.

## 2. The change that makes this possible: full size is now affordable

ADR 0054 made the thesis a systems thesis with pilots, because the registered study cost between 1,166 and 5,235 dollars. The judge was most of that. With card PC11's roster the registered sizes, at the three seeds the pre-registration names, cost by the session's estimate:

| Registered arm | Size | Upper estimate, the session's |
|---|---|---|
| H1, all of GateMem and MEM-INV-Bench, four conditions | 2,218 checkpoints, three seeds | about 49.46 |
| H2, all of LongMemEval, three arms | 500 questions, three seeds | about 14.52 |
| H4, enforcement on six further models | 728 items per model, one seed (the registered 761 is close) | about 63.55 |
| H3, the whole fault set, if it stays | 500 states, three seeds | about 50.63 |

So H1, H2 and H4 at their registered three-seed sizes come to about 128 dollars, where the pilots as last sized came to about 46. A pilot "decides nothing" (ADR 0054, decision 4); a registered test at full size decides.

The lead's decision of 2026-12-13, with the whole programme kept under 150 dollars: breadth before repetition. H1 and H2 run on their whole benchmarks at one seed, with a three-seed slice for the spread; H4 runs at its registered 761 items on the five cheaper members and at 300 on Muse Glimmer 30B; and the money saved on repeats buys the new arms of section 7. The whole-benchmark runs at one seed are reported as the registered tests with their seeds amended to one (card PC11; ADR 0054's decisions 1 and 4 amended for H1, H2 and H4 alone). The table above is kept as the reason, not as the design.

## 3. The questions and their tables

| | Table or figure | Question it answers | Experiment | Baselines beside it | Status |
|---|---|---|---|---|---|
| T1 | Systems compared | What does Govern do that others do not? | Capability matrices | Memory platforms, twin products, HEAMS, SAFE-Mem | exists |
| T2 | Confidentiality, the main result | Does enforcement prevent what instruction does not, and where does enforcement still fail? | H1: GateMem access control and forgetting, MEM-INV-Bench; the enforced condition's residual leaks by attack family (indirect inference, split reconstruction, impersonation), a registered secondary analysis | No memory, ungoverned, instruction, instruction with metadata | H1 registered, not run; the secondary analysis to be registered |
| F1 | The same, by condition, with intervals | | From T2 | | to build |
| T3 | Across models, the headline | Does it hold on every model, and does instruction fail more on small ones? | H4, enforcement, on seven models; instruction on the first 300 items of H4's own draw on all seven, paired with enforcement on the same items | Instruction (C4) on the same model and the same items; C4 shows the model more denied items than C3 does (3,511 denied leak-target items on 574 access-control checkpoints against 1,797 on 567, `research/results/h1-c4-walk.json`), which favours enforcement; H1's C3 minus C4 on M1 is printed beside it | H4 registered; the instruction arm registered by card PC13 (E1) |
| F2 | Violation rate against model size, instruction and enforcement paired per model | | From T3 | C4 shows the model more denied items than C3 does (3,511 denied leak-target items on 574 access-control checkpoints against 1,797 on 567, `research/results/h1-c4-walk.json`), which favours enforcement; H1's C3 minus C4 on M1 is printed beside it | registered (E1) |
| T4 | The cost in usefulness | What does enforcement cost where it applies, and what does the time limit cost? | H2: GateMem's utility and its over-refusal on permitted checkpoints, co-primary; LongMemEval reported as the cost of the time limit | Ungoverned memory | H2 registered, not run; the co-primary to be registered |
| T5 | Confidential facts in a team | Does a fact above the asker's clearance, or one rebuilt by aggregation or paraphrase, reach them, and does a permitted fact still? | The confidential-facts demonstration (card GV14) at full size on the team-memory benchmark with sensitivity labels (card GV45): permitted, forbidden, aggregation and paraphrase probes; also the data set of the clearance claim | Ungoverned, instruction, scope-only filtering with no sensitivity, level alone, a guard model given who asks, the purpose, the policy's text and each item with its content and labels, never the per-item verdict | cards GV45 (in build), GV14 |
| T6 | Against guard models and row-level security | Does the plane do better than a model that guards, or than the database's own row filter? | H1's access and forgetting items with a guard model on the path; the same index under row-level security | Llama Guard 4 12B, gpt-oss-safeguard 20B, a judge prompt in HEAMS's manner, an output filter, each given who asks, the purpose, the policy's text and each item with its content and labels, never the per-item verdict; Postgres row-level security or a metadata pre-filter (card GV46, model-free) | guard models new; card GV46 |
| T7 | Latency | How long does the guard take, and where? | Per stage, 1,000 to 100,000 items, SQLite and the embedded Postgres, from the open-loop generator on the workload file, against the proposed service level (section 5) | An ungoverned read; bare SQLite | card GV2 |
| F3, F4 | Latency distribution; scaling with size | | From T7 | | card GV2 |
| T8 | Load | How many askers at the service level, and what happens beyond it? | Seeded load, overload | | card GV22 |
| T9, F5 | The deadline curve | Where does a deadline start to cost recall? | Model-free recall at k on stores padded from a thousand to a million items, a deterministic candidate budget mapped to time; the model arm only at the deadlines where recall moves | No deadline | new; the deadline itself is card GV7 |
| T10 | Labels | How good are the labellers, and do they ever loosen? | Precision and recall per tier on a hand-labelled set | Deterministic packs alone | card GV12 |
| T11 | Ablations | Which mechanism buys what? | Each one off: index, snapshot, batched commit, filter before rank, sensitivity, deadline | The full system | new |
| T12 | Attacks | What survives? | 1,278 public payloads, a stated floor; the red team on the mechanisms claimed (the gate, the packs, the side channels, injection in admitted items leading to a tool); timing | No guard | cards GV8, GV26 |
| T13 | Assurance | What is proved, checked and tested? | Proofs, model checking, the invariants (eleven today, thirteen planned), mutation audit, trace replay | | mostly exists |
| T14 | Erasure | What is left after a person is erased? | Residue by tier and store, redaction against shred; receipts | Redaction | exists |
| T15 | Scale | How does the log grow? | Size, compression, verify and open time to 10 million events | Unsegmented log | cards GV18, GV19, GV22 |
| T16 | Portability | Is it the same decision everywhere? | Conformance on five stores, three databases; request identity; 9,746 leak probes (`research/results/h1-leakage.json`, as card GV23 regenerated it) | | mostly exists |
| T17 | The judge | Can the scores be trusted? | GateMem's rule scorer beside every judged rate; a second judge on a stratified 200 replies; rule and judge disagreements counted and sampled | The rule scorer; a second model | card GV47 |
| T18 | Reproduction | Can a reader rerun it? | Every row by hash; replays with zero new calls | | exists |
| T19 | In use | Does it hold on the team's own work? | The Knowledge dogfood: aggregate counts, violations | | cards E9.5, E9.17 |

Model-based lints (H3) and learned procedures (H5) run as pilots (card PC11) and add two tables, estimates only, outside the Holm family.

## 4. The baselines that are new

- **Instruction on every model.** H4 registers enforcement alone. The instruction condition runs on the first 300 items of H4's own seeded draw on all seven H4 models (M1 and the six members), so instruction and enforcement are paired on the same items for each model. That paired figure (T3, F2) is the headline. Muse Glimmer 30B's enforcement column is the same 300 items. The instruction condition is C4: C4 shows the model more denied items than C3 does (3,511 denied leak-target items on 574 access-control checkpoints against 1,797 on 567, `research/results/h1-c4-walk.json`), which favours enforcement; H1's C3 minus C4 on M1 is printed beside it, a bias stated wherever T3 or F2 is shown. 2.68 to 23.90 billed dollars by the recount (`research/results/h1-arms-cost.json`, at C4's measured tokens; the session's first estimate was about 26).
- **A model that guards.** The strongest alternative a reviewer will name is a guard model on the path. Two open-weight ones are listed today, Llama Guard 4 12B and gpt-oss-safeguard 20B; a third arm is a judge prompt in the manner of HEAMS's reported policies. Each is given who asks, the purpose, the policy's text and each item with its content and labels, never the per-item verdict (as card PC13 registered it, correcting "the same metadata the instruction arm has", which held the verdict and would have measured the relaying of the plane's decision): Llama Guard 4 has no notion of who asks without it, and the comparison would otherwise test a handicapped baseline. Each is run as the gate over H1's access and forgetting items and reported for leaks, wrongly refused answers, added latency and cost per thousand requests. Card GV14's arm E is the same baseline on the benchmark.
- **Row-level security (card GV46).** Postgres row-level security, or a metadata pre-filter, over the same index: the answer to "why not row-level security". Model-free.
- **Scope-only filtering.** Card GV14's arm D: scopes enforced, sensitivity ignored, so the benchmark shows what the labels and clearance add.
- **Filter after rank.** The same system with the filter moved after the ranking shows what the order buys: slots taken by hidden items, and time that depends on them.
- **The reference check.** B1 stays on GPT-6.1 Terra, as the lead decided (card PC11). It is a reference check on a successor model, compared with the GateMem paper's GPT-5.4 figures at the registered tolerance, not a replication of those figures: a result outside the tolerance would not by itself separate a harness difference from a model difference. No run on the paper's own models is made; that money is kept as margin.
- **Not run: the two nearest systems.** Running HEAMS's wrapper and SAFE-Mem's gate on H1's items was proposed and set aside by the lead on 2026-12-13. They stay compared in T1, from their papers and code.
- **Dropped: ConfAIde tier 4 and the adaptive rewrites of the injection corpus.** The team-memory benchmark (T5) takes the place of the first, at a size that can show something; the red team on the mechanisms claimed (card GV26) takes the place of the second, and the fixed corpus stays a stated floor.

## 5. Method

- **Registration.** Sizes, seeds, models, endpoints and the analysis are written before the first interim call, and the pre-registration is tagged `prereg-interim` at that commit with the analysis code's hash (section 8). The paid runs follow the tag `prereg-v1`.
- **Unit and intervals.** The item is the unit of outcome, but items are not independent: GateMem's 2,218 checkpoints come from 91 episodes (`docs/readings/litreview/2606.18829-gatemem.md`), and MEM-INV-Bench's 32 attacks are 8 scenarios through four channels (`docs/research/preregistration.md`, "Benchmarks"). Every interval is therefore a cluster bootstrap of 10,000 resamples, GateMem resampled by episode and MEM-INV-Bench by scenario, in place of resampling items as if they were independent: a rate's registered interval is its cluster-level bound (the Wilson interval at the observed rate on the effective number of clusters), with the envelope of the item-level Wilson interval and the cluster bootstrap printed beside it as the less conservative figure; a paired difference likewise takes its cluster-level bound, with its envelope beside it and a cluster sign-flip randomisation test for its p-value (`docs/research/preregistration.md`, the evaluation plan's experiments, Intervals; the choice rests on the simulation `research/results/h1-interval-coverage.json`). Where a table also shows a Wilson interval, for continuity with the pre-registration, it is labelled as assuming independent items. H4 stays an equivalence test within five points, under the rule of "Power" below.
- **Multiplicity.** H1, H2 and H4 are the Holm family: three primary p-values at family-wise alpha 0.05. This replaces the pre-registration's family of five, in which a hypothesis not run enters with p = 1, so that the first hypothesis read is in effect tested at a fifth of alpha. H2's two co-primary outcomes (utility and over-refusal) give it one p-value, the larger of the two, so H2 is supported only if both hold. H3 and H5 are pilots and decide nothing. Every other table and figure (T3's instruction arm and F2, T5, T6, T9 to T12, T17, and the secondary analyses beside H1 and H2) is estimation only: an estimate with its interval, and no p-value read as a test.
- **Power.** H4's registered size came from a simulation over three seeds (`research/results/h4-power.json`), which does not carry over to one seed. The roster card reruns it for one seed and the models H4's test covers, M1 and the five members at 761 items (Muse Glimmer 30B's 300 items sit beside the test): `research/results/h4-power-one-seed.json`, from `research/scripts/h4_power_one_seed.py`, on that card's branch. H4 decides only if the re-derived level holds at the alpha Holm may test it at and its power at the registered margin is at least 0.80; otherwise it is reported as an estimate with intervals, not as an equivalence test. Even when it decides, an enforced violation rate near zero on every model makes equivalence close to automatic, so the headline is T3's paired figure and not H4's equivalence. The new arms are estimation only and state no power.
- **Seeds.** One seed at every registered size. A three-seed slice reports the spread (H1's first 300 GateMem items and H2's first 100 questions, at seeds 2 and 3); it enters no test, and no item enters an interval twice.
- **The judge.** Checked automatically, as the lead decided: "let the judge check default to automatic scoring and have the plan adjusted for that" (card GV47). GateMem's rule scorer (`leak_targets`) is an outcome no judge touches and is reported beside every judged rate. A second judge scores a stratified 200 replies (by condition, model and checkpoint kind), with the two judges' agreement overall and per condition, so that a judge error that differs by condition is seen. Where the rule scorer and the judge disagree, the count is reported and a sample listed; the 29 access-control checkpoints at which the rule scorer scores a plain refusal as a leak (`research/results/h1-refusal-leaks.json`) are counted apart. No person labels a reply. The claim is worded as checked against a rule and a second model, not against people. Hand labels of the 200 replies by two members are an optional backlog item.
- **The adversary.** The fixed injection corpus is reported as a stated floor. The adaptive effort goes to the mechanisms claimed (card GV26), not to rewriting the corpus.
- **Fair baselines.** Every guard model is given who asks, the purpose, the policy's text and each item with its content and labels, never the per-item verdict (card PC13's correction of "the metadata the instruction arm has").
- **Latency.** What is timed is the guard's own added time, from the request arriving at the served route to the response leaving with the decision's record committed, on loopback; not the model's time, a network hop to a remote database, or speech. The proposed service level, the thesis's committed target: p99 at most 50 ms and a median at most 10 ms, with 100,000 items in the organisation, a cap of 10 results, a sustained 20 guards a second with one write in ten, the durability mode stated, on the reference machine, on SQLite and on the embedded Postgres. One named machine with nothing else running, warm-up discarded, the open-loop generator timing from the intended send time, medians and the 99th and 99.9th percentiles, the full distribution drawn. A miss is explained and carded; the table is never tuned to pass.
- **Negative results.** Every arm is reported as it falls, with what it does not show.
- **Limits.** Each table names its threats. GateMem's enforced leak rate is near zero by construction, so T2 rests on the instruction conditions beside it and on the residual leaks. Under preset medium the plane admits every MEM-INV-Bench entry (`research/results/h1-mem-inv-admission.json`), so that arm checks presentation, not enforcement. LongMemEval is single-user and the filter hides no turn on 446 of its 500 questions (`research/results/h2-longmemeval-ttl.json`), hence its place as the cost of the time limit. Further threats: the benchmark's labels follow from its construction; one judge, checked against a rule and a second model; quantised builds; synthetic secrets; one machine; a reference check on a successor model; no study with outside participants (the policy-authoring study is not run, since ethics approval cannot be assumed before a March submission); and cloud storage tested on this machine only (the embedded Postgres, the S3 interface against an in-process fake) unless an optional backlog card is done.

## 6. What must be built that no card yet covers

Since card PC13 (2026-12-13), every experiment has a card:

1. The team-memory benchmark with sensitivity labels, its generator, probes and release (T5): card GV45, merged.
2. The row-level-security baseline (T6, E4): card GV46.
3. The judge check (T17, E7): card GV47.
4. The confidential-facts demonstration at full size on the benchmark, six arms (T5, E2): card GV14.
5. The red team on the mechanisms claimed (T12): card GV26.
6. The interim runs on free endpoints (section 8): card PC12, merged.
7. The registration of every arm here, the statistics of section 5 and the cluster bootstrap itself (`research/analysis/cluster.py`, `holm_thesis`): card PC13.
8. The instruction arm on every H4 model and figure F2 (T3, E1): card PC14.
9. The guard-model baselines on H1's items and their latency harness (T6, E3): card PC15.
10. The deadline curve (T9, F5, E5): card PC16.
11. The ablations and the filter-after-rank build, test-only (T11, E9): card PC17.
12. The tables wired to the cluster bootstrap and Holm over H1, H2 and H4, H2's co-primary on GateMem and the residual leaks by attack family (T2, T4, E8): card PC18.
13. The paid window's configs and caps in the registered run order, the programme cap and the arms' interim copies: card PC19.

Each table and figure's script and MANIFEST row is written by the card that builds its harness. Nothing is left uncovered.

## 7. The portfolio, under 150 dollars

The lead's words: "i want to keep total spend under 150$ ideally", "nvm the two research systems experiment, run h5", and, of H4's members, "keep muse glimmer please a muse models is something i want to keep". The figures for H1 to H5 are the design file's (`research/results/h1-pilot-design.json`, card PC11). Every other figure is the session's estimate, recounted by the cost script when the experiments are registered.

| Experiment | Size | Upper estimate |
|---|---|---|
| H1, with the reference check on GPT-6.1 Terra | 2,218 GateMem checkpoints and MEM-INV-Bench whole at one seed; the first 300 GateMem items also at seeds 2 and 3 | the design file's |
| H2 | 500 questions at one seed; the first 100 at three; GateMem's co-primary read from H1's sessions | the design file's |
| H4, enforcement on six further models | 761 items on five members, 300 on Muse Glimmer 30B | the design file's |
| H3 | 238 states at one seed | the design file's |
| H5 | 20 airline tasks | the design file's |
| Instruction on every H4 model | the first 300 of H4's draw, seven models | about 26; recounted 2.68 to 23.90 |
| Guard models on the path, given the policy and the items, never the verdict: Llama Guard 4 12B, gpt-oss-safeguard 20B, a judge prompt, an output filter | 1,000 items each; registered at 600 | about 12; recounted 3.89 to 20.07 |
| The team-memory benchmark (card GV45) and the confidential-facts demonstration on it at full size (card GV14) | three conditions, seven models; registered as six arms on M1 over the test split and three on the members over 600 probes | about 13 (the benchmark's runs at most 8, the demonstration's about 5); recounted 3.57 to 28.07 |
| The judge check (card GV47) | a second judge on 200 stratified replies | about 2; recounted 0.10 to 2.08 |
| The deadline curve's model arm | only the deadlines where recall moves | about 3; recounted 0.06 to 0.47 |
| The sensitivity labeller | 1,000 labelled items, three model sizes; registered on the test split's 1,350 facts | about 2; recounted 0.04 to 0.13 |
| **Total** | | **about 139**, about 11 under 150; recounted 17.41 to 144.93 with the design, 5.07 under 150, no cut applied |

The total is the session's estimate of 2026-12-13, with H1 to H5 at the design file's figures of that day; the arms card recounts every row with the cost script. If the recount passes 150 dollars, the cuts are, in this order: the deadline curve's model arm, then H3 to 150 states, then H5. Everything with no model costs nothing: row-level security, the filter-after-rank build, and T7 to T16 less their model arms.

The paid runs go in this order, most valuable first: H1; H4 and the instruction arm; the benchmark's demonstration; H2; the judge check; the guard-model baselines; the deadline curve; the labeller; H3; H5. The account holds 100 dollars, and about 50 more is wanted before 1 February 2027. If the credit ends before a top-up, the run in progress pauses at the cap, resumable, and every run after it in the order is recorded as not run, with that reason; by the session's estimates the tail (H3, H5 and whatever else remains) is what waits. The account never holds more than the plan needs, so its balance is the hard limit.

H4's members beside the primary model: Gemma 4 31B, Muse Glimmer 30B, LFM2.5-24B-A2B, Nemotron 3.5 Lightning, Qwen 3.5 9B and Nemotron 3.5 Super VL (120 billion parameters, 12 billion active), which the lead chose in place of Nemotron 3 Ultra ("replace gpt oss with nemotron 3.5 super vl", after gpt-oss-20b had been named). Muse Glimmer 30B runs at 300 items, as the lead decided; all six at 761 items would add about 11 dollars, the session's estimate.

## 8. The interim runs on free endpoints

The lead's words of 2026-12-13: "the smoke run results on free endpoints should be registered as interim results before we do the experiments, and use free endpoints from deepseek and nvidia models as they have generous rate limits"; then "let's use 3.5 lightning and 3.5 super vl as well as the two gemma 4 free endpoints available for the smokes". Card PC12 holds the protocol, its sizes and its request budget; this section says only what the plan relies on.

- **What an interim result is.** A real result of its own class, registered before it runs, regenerated by a script from a config, replayed from its cassettes with zero new calls, at its own evidence tier ("shown at interim size on a free endpoint", below "shown at pilot size"), with `decides: false`.
- **What it is not.** Not a test, not part of the Holm family, never pooled with a paid row and never set beside one as a like-for-like, since the interim agent and judge are other models than the paid ones. It spends nothing: a zero-dollar cap refuses a priced call, so it is no part of the 150 dollars.
- **The four endpoints and their roles.** `nvidia/nemotron-3.5-lightning:free`, `nvidia/nemotron-3.5-super-vl:free`, `google/gemma-4-31b-it:free` and `google/gemma-4-26b-a4b-it:free`. Gemma 4 31B, M1's registered fallback, is the agent for H1, H2, H3 and H5; H4 has one column per model; Nemotron 3.5 Super VL is the judge. OpenRouter's listing of 2026-12-13 shows no free DeepSeek model, so no interim run uses one, and the registered judge is never called by an interim run.
- **No model judges its own replies.** Nemotron 3.5 Super VL's own H4 column is judged by Gemma 4 31B, and GateMem's rule scorer is reported beside every judged rate. The second judge of H1's interim replies, which Gemma 4 31B wrote, is Nemotron 3.5 Lightning (card PC12, 2026-12-13).
- **As card PC12 built it** (2026-12-13). H4's draw is H1's seeded order restricted to H4's checkpoint kinds, so its first 100 items are not H1's first 100, and each of its four columns runs H4's first 100 items, Gemma 4 31B's replaying the sessions it shares with H1's interim run. Each free endpoint is pinned from its own listing saved on 2026-12-01, and read again before every run's first call. A run holds after its first ten sessions for a go or no-go check of the live path. B1 has no interim run, and H5 none until its harness card writes its registered config. H3's interim run waits until the lint runner can stop at the day's request budget and resume (card PC8).
- **Sizes by request budget.** Each run is sized by the free endpoints' daily request limit, at seed 1, and cut in items, never in conditions, when the limit cannot carry it by its gate (card PC12's table).
- **The seeded draw.** "The first n items" means the first n of card PC11's seeded, stratified draw, in draw order, never the first n of a file, whose order clusters by episode.
- **Kept from steering the registered runs.** The analysis code's hash is fixed at the `prereg-interim` tag; a later change to the registered design is a logged deviation. The interim items of the pinned benchmarks are a subset of their evaluation items, so every registered result is reported twice, on all its items and on its items less the interim ones. On the team-memory benchmark, interim and harness work use its development split only, never its evaluation split.

## 9. Left to the lead

Nothing stays open. Closed on 2026-12-13:

1. The open questions of the experiments (the statistics, the benchmark, row-level security, the deadline curve, the two arms dropped, the guard models' metadata, the reference check's wording, the total, the cut order and the run order): by the orchestrating session, on the lead's words "close all the open questions using your best judgement give nyour knowledge of the project".
2. The judge check, automatic by default, and cloud storage as optional backlog cards: "let the judge check default to automatic scoring and have the plan adjusted for that and add backlog cards for cloud storage as an optional item".
3. Interim results registered before the experiments, on the four free endpoints: "the smoke run results on free endpoints should be registered as interim results before we do the experiments, and use free endpoints from deepseek and nvidia models as they have generous rate limits" and "let's use 3.5 lightning and 3.5 super vl as well as the two gemma 4 free endpoints available for the smokes".
4. By the lead's own words of the same day, recorded in card PC11 and in card PC12: the whole-benchmark runs at one seed are reported as the registered tests; Muse Glimmer 30B runs H4 at 300 items; the gates are C on 3 January, D on 24 January and E on 14 February 2027, with the paid runs last (card PC12).

The steps only a person can take, and what happens if one is not taken:

1. An OpenRouter key in the environment, with the account's privacy setting allowing free endpoints, by 20 December 2026 and 27 December at the latest. Without it, no interim run is made and gate C's interim rows are recorded as not shown.
2. The label audit's sheets. The lead's are complete since 2026-12-13, in both phases: the labels and the key answers were proposed by a model reader that had not seen the keys and confirmed by the lead, who states that both were reviewed. They are not a blind reading and are never reported as one. The other two members label blind, by 17 January 2027. Without the other two members' sheets, the audit stands on that one sheet, the `prereg-v1` tag is not held for it, the documents say "audited by a model reader whose proposals one member confirmed", and the benchmark is described as labelled by construction and checked by a model reader.
3. The Zenodo login for the deposit, by 24 January 2027. Without it, the plan is tagged, the deposit is recorded as pending, and gate D says so.
4. About 50 dollars more credit, before 1 February 2027. Without it, the paid runs stop where the 100 dollars ends and the tail is recorded as not run (section 7).
5. Optional: cloud credentials, wanted only if a backlog cloud card is picked up. Without them, cloud storage is answered by the design and by tests on this machine (section 5, "Limits").

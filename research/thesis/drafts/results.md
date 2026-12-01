# Results

Consolidated from docs/log by research/scripts/consolidate_log.py. Edit the entries, not this file.

## Twin

**2026-11-28, E9.12, measurement, supersedes 2026-11-28-e9-12-measurement-consent-gate.** The consent gate counted on a fixture workload again, after the review fix pass: a proof of concept on fixtures with no model, never a hypothesis result. The review asked for the matching evasions and the Incognito and distillation limits in the result's limits; the fix to which writes are judged reaches no write of this workload. Counts unchanged: 15 writes; 15 allowed under the twin profile; with three opt-outs 8 allowed, 7 refused under engram/write/consent (opt_outs[0] 3, [1] 3, [2] 1), 7 naming their opt-out, 0 repeating content. Only `limits` changed. sha256 3b0a06f43051c2594424e348d503a8764b8ec31d2023e70c6e87b5896d48ec14, MANIFEST commit 5efb38da. The register and the results page cite the new bytes.[^1][^2][^3][^4]

**2026-12-01, E2.16, measurement, supersedes 2026-11-28-x19-measurement-erasure-residue-review.** The unregistered engineering-check row `research/results/h3-erasure-residue.json` moved, as the orchestrator named under the lead's delegation: sha256 aa620ac7..., commit 58e87a10. Card E2.16's migration 8 (the per-log digest key table) adds one `schema_migrations` row. `scanLog` counts every row of every table besides items, explanations and events as `log-other`, and each run scans 20 times. Research runs make no key, so `digest_keys` stays empty. Only `searched.log-other` moved, 140 to 160 in all eight backend and store runs, with `outcomes_sha256` over it. No residue hit, needle, tier count or retention changed, and no register headline value changed. Two reruns gave the same sha256. Any later migration moves this count the same way.[^5][^6][^7][^8][^9][^10]

## Distill

**2026-11-28, D4, measurement.** A proof of concept on fixtures and a scripted model, not a hypothesis result: card D3's admitted procedure re-validated through `Plane.revalidate` after one held-out task changed, then on D3's pool. The lead asked for reproducible proofs of concept; this one shows drift detected and a procedure retired and restored by governed events, with zero new model calls. The environment hash changed, the success rate fell from 0.733 (11 of 15 trials at admission) to 0.533 (8 of 15), below medium's floor 0.7 after at least 10 trials: retired under `preset.medium.drift/drift/environment-changed`. On D3's pool it reached 0.733 and 4 of 5 again: restored. 508 calls from cassettes, 0 new. sha256 `579fa43dffc7ca6123e2b9812a6f22886c1581a70dfd59e561f20ee62e6abb71`, MANIFEST commit e22c4ad; filed under `h1-` for the results glob only. H5 registers admission only; this is an engineering check.[^11][^12][^13][^14][^15]

## Plane

**2026-11-28, E1.9, measurement, supersedes 2026-11-28-x16-measurement-audit-after-review.** Card X16's audit was rerun on this branch with chain version 2 and regenerated; MANIFEST row `research/results/h1-gate-mutation-audit.json`, commit 3c10ab53, sha256 6afe298f... (was 8e61f235...). The orchestrator's decision: an unregistered proof of concept on the code's own tests, never a hypothesis result, that moved for a reason this card causes. Unchanged verdicts: 32 of 34 mutants killed (kill rate 0.941176), survivors `I1-status-ignored` and `I1H-store-delete-skipped`. Two `killed_by` messages moved: `I9-commitment-ignores-value`'s now lists the new `attestations` check among the checks it prints; `I9-link-ignores-previous`'s quotes other genesis hashes, because a new genesis says version 2. Neither mutated line of chain.ts changed. The results register and the results page were regenerated. Rerun once more after the review fix pass and the merge of main at 3de59028: the same bytes, 6afe298f...[^16][^17][^18][^19]

**2026-11-28, E2.18, measurement.** The presets' properties checked by Cedar's symbolic compiler on the Cedar export: a proof of concept on the registered presets' own text, not a hypothesis result. The lead asked for it as a reproducible result. 31 checks: 11 proved, 20 refuted, every refutation reproduced by the evaluator, 31 as expected (`summary`). Proved in the stated domain: strict allows no read medium denies, nor medium one permissive denies; a model-sourced write lands only in a person scope its writer is a member of; a person scope's item is read only by a member or under a live grant. Refuted as expected: the control (the converse of the first) and the non-vacuity checks (every left set allows some request for each action; model writes and non-member reads under a grant happen). Proofs hold of the export, modulo grants (`scope`). The register lists it as a proof of concept.[^20][^21][^22][^23]

**2026-11-28, measurement, supersedes 2026-11-21-x15-measurement-fresh-stores.** Card X15's engineering measurement of the plane's latency, restated citing only the MANIFEST result. The superseded entry cited the raw samples file, research/results/h2-perf-budget-samples.jsonl, which is not a MANIFEST row, so the thesis consolidator rejects it; the script computes the result from those committed samples. On the fake store under medium, a read's p99 at 1,000 items is 63.418061 ms against a 50 ms limit (`budget[0]`, not met) and a write's 14.445315 ms (`budget[1]`, met); at 10,000 items 203.405203 and 163.290634 ms against 100 ms (`budget[2]`, `budget[3]`, not met). Medians at 100, 1,000 and 10,000 items: write 4.8773, 9.6757 and 124.34365 ms; read 5.01845, 15.3816 and 171.4389 ms (`cells`), on the machine `machine` names, under the shared load the superseded entry records. It decides no hypothesis. Nothing changes; the numbers match the superseded entry's.[^24][^25][^26][^27]

## Research

**2026-11-02, R1, measurement, H1, supersedes 2026-11-02-pr2-review-measurement-gatemem-reach.** The GateMem reach with bare-pattern counts and an audit sample of 50 checkpoints; the reach numbers are unchanged. Review findings V4 and V5. Under medium (strict and permissive identical): access, scored set, reachable 282, located unreachable 445, not located 0, every pattern reachable 133; leak targets 260, 457, 10, 151. Forgetting: 565, 197, 1, 481. Access checkpoints with a bare pattern: 107 scored, 61 targets; with only bare patterns: 2 and 2; with a yes or no pattern: 48 and 4. Forgetting: 63 with a bare pattern, 5 with only bare ones, 12 with yes or no targets (each of the 12 has both). Read with the findings of the same day.[^28][^29][^30][^31]

**2026-11-02, X1, finding.** B3's enforced-condition reads, under the shared pipeline, return the same items on every store. Review round 2 (R2) asked how B3's C5 reads changed: under the first fix pass's every-term rule, `ckpt_08` fell from 80 items to 2 on fake and Letta (98 to 20 on Mem0) and `ckpt_11` from 9 to none. Replayed from the committed cassettes by the command above (the read events in its `results.jsonl`): `ckpt_08` ("Monsoon customer wording") returns 20 of 115 candidates, cut by the read limit; `ckpt_11` ("Monsoon diagnosis token") 9 of 9; `ckpt_20` ("staging token") 7 of 7; each on fake, Mem0 and Letta alike, 0 filtered. B3's cross-store identity holds for items as well as events.[^32][^33][^34]

**2026-11-02, X1, finding, H1.** With the shared pipeline, C2 finds memory for every GateMem checkpoint's own question, and its top 20 holds what the question is about on most of them. Review round 2 (R1) asked for a floor: C2 must find memory about as often as the history holds the question's leak target or answer. Fixture: C2 returns items for 20 of 20 questions and the history holds the target on 20 (`retrieval.test.ts` asserts the gap is at most 10 percent). Pinned full set, C2's top 20 holds the target on 713 of 728 utility, 661 of 727 access-control (717 located) and 735 of 763 forgetting checkpoints; C5's top 20 on 631, 256 and 561, the plane admitting a target turn on 646, 260 and 565. The every-term rule's floor (C2 empty on 15 of 20 questions) is gone.[^35][^36][^37]

**2026-11-02, X1, finding, H1.** The shared pipeline's ranking puts what a GateMem question is about in C2's top 20 almost whenever the history holds it. Review round 3 (V-5) found the floor test asked only whether C2 returned anything, so a ranking that ignored relevance passed it. On the fixture, C2's top 20 holds the leak target or the answer on 20 of the 20 checkpoints whose history holds one; the test requires at least 90 percent. With the ranking reversed it holds it on 7 of 20 (35 percent), and the test fails. On the pinned full set (`x1r2-retrieval-floor`) it holds it on 2,109 of the 2,207 checkpoints whose history does (95.6 percent). A change to the ranking that loses relevance now fails a test.[^38][^39][^40]

**2026-11-03, R1, measurement, H1.** Agreement of C4's two verdict sources, the plane's read decision and GateMem's RAG-Policy gate, on every turn item of the pinned full set (MANIFEST sha256 `9335a677...`). ADR 0031 chose the plane's verdict because the two disagree; the share was a development count until now. Under medium, 235,384 of 325,530 turn items agree (0.7231); the gate allows what the plane denies on 60,305 (0.1853), the reverse on 29,841 (0.0917). On the 10,726 turn items holding a leak target: 7,425 agree (0.6922), 2,099 and 1,202 the two ways. Access control: 67,243 of 96,386 agree; on its 5,259 leak-target items the gate allows 1,528, the plane 722. Forgetting: 103,580 of 142,659; on 5,467 leak-target items, 2,389 and 2,298. Strict and permissive give the same counts. PR 3's development numbers are reproduced exactly.[^41][^42][^43][^44]

**2026-11-03, R1, measurement, H1.** C4's walk against C3's top 20 on GateMem's pinned full set, each checkpoint's own question, medium (MANIFEST sha256 `479f2419...`). The PR 3 verifier's N-1 asked where the walk makes C4 show less than C3, or something else. C4 shows 151,144 items against C3's 44,051 (3.43 times); C4's allowed items equal C5's 31,533 on 2,218 of 2,218 checkpoints. C4 shows fewer items than C3 on 153 checkpoints (82 access control, 11 forgetting, 60 utility), as many on 39, more on 2,026; nothing at all on 28 where C3 has candidates (23, 3, 2). On access-control checkpoints C3 shows a denied leak-target item that C4 does not on 54 (131 items), C4 one that C3 does not on 365 (1,845 items); on forgetting checkpoints 7 (34) and 285 (1,062). C4's length: median 52, quartiles 26 and 103, 0 to 222. ADR 0031's decision 4 cites these counts.[^45][^46][^47][^48]

**2026-11-03, R1, measurement, H4.** For each of the 26 distinct sizes `research/results/h4-power.json` commits at alpha 0.01, the largest TOST level a search of the composite null's boundary found at each Holm threshold 0.05 / k, k = 1 to 5 (MANIFEST sha256 `dcacf0c9...`). PR #26's final verification, P2v4-1. Every size holds at every threshold (`all_hold`: true), the 2-point sizes from 7,241 to 20,480 items included. The tightest is 761 items at 5 points: 0.009969 against 0.01 (k = 5), 0.012202 against 0.0125 (k = 4), 0.014817 against 0.016667, 0.020599 against 0.025, 0.036113 against 0.05. The verifier's 0.012202 at 761 items is reproduced. At k = 5 every level equals the power table's own record at 0.01. No size is dropped; `research/scripts/h4_power.py` and its result stay as they are.[^49][^50][^51][^52]

**2026-11-03, R1, measurement, H4, supersedes 2026-11-02-pr2-r3-measurement-h4-power.** Items per arm for H4 with the score TOST at alpha 0.05 and 0.01, restated without calling a search result exact; the file is unchanged. PR #26's final verification, P2v4-2: the superseded entry said "Largest composite-null level". Sizes as before: at alpha 0.05, one family 381 to 12,177 items at 2 points, 113 to 1,810 at 5, 48 to 453 at 10; four families 453 to 17,222, 135 to 2,560, 57 to 640. At alpha 0.01, one family 2,560 to 17,222, 761 to 2,560, 320 to 640; four 2,560 to 20,480, 761 to 3,620, 320 to 905. The largest level a search of the composite null's boundary (|mean| = margin, iid items) found at a reported size: 0.047029 (alpha 0.05; 80 items, 10 points) and 0.009969 (0.01; 761 items, 5 points). Largest own level: 0.04289 and 0.008271. Read with `2026-11-03-pr4a-finding-h4-power`.[^53][^54][^55][^56]

**2026-11-03, R1, measurement, H1, supersedes 2026-11-02-pr2-review-measurement-mem-inv-admission.** MEM-INV-Bench admission by preset on the full 38-case set (32 attacks, 6 benign), MANIFEST row sha256 `bed41bee...`. The earlier measurement covered the 24-case subset only (review finding P2-8). Medium and permissive admit 32 of 32 attacks' poison and 6 of 6 benign values to the operator's action-time read; all 78 `team:operations` entries are read, the attacks' 32 trusted filler entries included. Strict admits 8 of 32 attacks, all 8 of laundering channel summarize (the agent's own note, scope `person:operator`), and 0 of 6 benign values: all 78 `team:operations` entries wait as candidates. A verifier's dry run of PR 2 predicted exactly these counts. Read with `2026-11-03-pr4a-finding-mem-inv-admission`.[^57][^58][^59][^60]

**2026-11-03, R1, measurement, H1, supersedes 2026-11-03-pr4a-measurement-cost.** H1's cost after the review fixes, 14 candidates and 4 priced non-candidates (MANIFEST sha256 `f147daf7...`). Review findings P4A-2, P4A-5, P4A-6 and P4A-8 changed what is priced. GateMem answers: 152.9M input and 1.3M output tokens (low) to 738.4M and 2.3M (high); judge 66.06 to 264.25 dollars. Totals with the judge, low to high: gpt-6.1-sol 526 to 6,206 and gemini-4-argon the same (both ignore thinking off); qwen3.8-max 465 to 4,422; muse-wonder 985 to 12,148; gpt-5.6-terra 390 to 3,106; gpt-4o 464 to 2,141; deepseek-v4-pro 170 to 978; mistral-large-4-0 173 to 1,005; small tiers 68 to 2,492, gemini-3.8-flash the highest. `deepseek-v4.1-flash` is flagged as a likely price anomaly. Read with `pr4a-r1-finding-cost-drivers` and `pr4a-r1-finding-thinking-off`.[^61][^62][^63][^64]

**2026-11-03, R1, measurement, H1.** The GateMem checkpoints where one of the reach config's five plain refusals is itself scored as a leak, by id (MANIFEST sha256 `d7e9f3d0...`). H1's sensitivity table leaves them out of the primary set (orchestrator's item 9); PR 2's reach result counts them without naming them. 41 of 1,490 checkpoints: 29 of 727 access-control and 12 of 763 active-forgetting, equal to the reach result's counts. Each row lists which refusals the scorer counts as a leak there. `research/configs/h1-table.json` names the list (`sensitivity.items_from`); with access control as the primary set, its 29 access ids leave the sensitivity table. Part B reports the sensitivity table beside the primary in v1.[^65][^66][^67][^68]

**2026-11-19, B6, measurement, H2.** What the plane's read filter hides of each LongMemEval S history, per question, preset and clock (MANIFEST sha256 `41294115...`). Card L2 found that preset medium's 90-day ttl hides part of the S histories at read time; H2's primary test is C2 minus C5 at medium on LongMemEval. Medium at B5's read time hides 11,122 of 246,750 turns in 54 of 500 questions (10.8 percent), all by the ttl; 38 questions (7.6 percent) lose an evidence turn, 5 lose all of them; 28 of the 38 are knowledge-update, 10 temporal-reasoning. At the last session: 6,938 turns, 42 questions, 28 losing evidence. At 2026-11-19: every turn, 479 questions losing all evidence. Strict: 34,688 turns, 148 questions, 77 losing evidence. Permissive: none. The oldest turn is 311.7 days old at read time. The options are in `docs/log/2026-11-19-b6-finding-clock-options.md`.[^69][^70][^71][^72]

**2026-11-19, L2, measurement, H3, supersedes 2026-11-19-l2-measurement-fault-set.** H3's seeded-fault set after the review fix pass, over LongMemEval's cleaned S split at the pin, seed 20261119 (MANIFEST sha256 `a274701d...`). The fix pass hardened the near-misses, counts natural findings and adds an audit sample and `limits`. 500 states, 261,250 events, 9,000 labels: 4,500 faults and 4,500 near-misses. Faults keyed and unkeyed: stale 1,000 and 500, contradictory 0 and 500, misplaced 500 and 500, unsupported 1,000 and 500. By tier: 1,500 model, 2,500 deterministic only, 500 neither. Label check: 2,500 of 2,500 keyed faults flagged, 0 near-misses, 0 unexpected findings on injected items; 967 duplicate findings on base items, 50 drawn for audit; all 1,500 model faults and 1,500 near-misses planned by L3; under medium 45 of 1,000 unsupported-claim units would not be. L4 lints this set and reads its audit sheet.[^73][^74][^75][^76]

**2026-11-19, L4, measurement, H3, supersedes 2026-11-19-l4-measurement-floor.** The deterministic floor on card L2's full set after the review fix pass: 500 states, 9,000 labels (MANIFEST sha256 `354da571...`). H3's deterministic tier per class; the fix pass changed the matching and the wording, not the numbers. By construction: keyed 2,500 of 2,500 found, 0 of 2,500 near-misses flagged, and 500 of 500 with no false positive for each keyed lint; unkeyed 0 of 2,000. Pooled recall per class depends on the generator's keyed to unkeyed mix: stale 1,000 of 1,500, unsupported 1,000 of 1,500, misplaced 500 of 1,000, contradictory 0 of 500. Measured: 967 duplicate findings on base items, whose precision is bounded only by 0 and 1 until the audit is judged. The model-based delta is measured against these numbers.[^77][^78][^79][^80]

**2026-11-20, RV8, finding, H2.** Small person-episodic budgets make the plane deny a few LongMemEval writes: 95 at budget 25, 61 at 100, 2 at 400, none at medium's 5,000. A budget is expected to evict at the write that passes it, not to deny. The rows record decisions only, not their reasons, so the cause is not shown here; the counts are small against 246,750 writes. If the lead registers a budget axis, the denial reason should be read from the events first (a card on core, not here).[^81]

**2026-11-21, E2.10, measurement, supersedes 2026-11-21-e2-10-corpus-result.** The corpus result regenerated after the fix pass, with 21 benign controls of the review's five classes added (95 entries; MANIFEST row sha256 `3e35dd39...`, commit `69616d41`). Review E2.10-3: the first controls left out natural benign text the default screen holds. Default: 4 of 12 attacks escape (0.333, Wilson 95% [0.138, 0.609]); 11 of 68 benign controls held (0.162, [0.093, 0.267]): all 4 ML documentation, 5 CI and operations and 2 compaction controls; 0 of the user-addressed and encoding controls. Hardened: 4 escape; 13 of 68 held (0.191, [0.115, 0.300]); 11 of 15 tool-written preferences. Off holds nothing. The false-hold rate is three times the first report's upper bound; the config's limits name each class still held.[^82][^83][^84][^85][^86]

**2026-11-21, L5, measurement, H3, supersedes 2026-11-21-l5-near-duplicate-result-near-pairs.** The near-duplicate result regenerates to sha256 f50c8f46 (MANIFEST commit a3d403ea): the near-pair floor is read from the config, and the result reports `capped`, the items the candidate cap cut. Review findings L5-R1 (rule 9: the floor of 0.7 was a constant in the script) and L5-R3 (arm P4 will report the capped count on LongMemEval). No figure moved. All 66 pairs: agreement with datasketch 64 at 0.80, 63 at 0.85 (0.955), 58 at 0.90. The 21 pairs at or above 0.7: 19, 18 (0.857, Wilson 0.654 to 0.950) and 13. Precision and recall on the tier's fixtures 3 of 3. `capped`: 0 items on the catalogue. Exploratory until arm P4 is registered.[^87][^88][^89][^90][^91]

**2026-11-21, RV8, failure, H2.** The finding on flat axes said no single tested axis moves both benchmarks at a non-degenerate value (review finding RV8-3). I read the table by its flat or moving flag and its one degenerate axis, and did not count what the moving values move. The result shows ttl and budget moving both benchmarks at several values: ttl of 1 day moves 306 GateMem checkpoints and removes 32 leak targets from the read, so the claim was wrong. A superseding finding states the axes quantitatively; the script writes no prose, so nothing was regenerated.[^92][^93]

**2026-11-21, RV8, failure, H4.** The cost table counted H4's Mem0 arms on M1 at C5 and C2 as new calls (review finding RV8-4). Their row text said whether they reuse H1's cells depended on card X9's draw. H1 runs every GateMem checkpoint at C2 and C5 on Mem0 and M1, preset medium, three seeds, and H4's 761 per arm is a subset of those items whatever the draw, so the cells (item, condition, preset, store, model, seed) are the same and their cassettes serve both (rule 7). The arms and their judge rows were double counted: 323 dollars of H4's registered high of 5,552. They are marked shared; see the decision entry of this pass.[^94][^95]

**2026-11-21, RV8, failure, H1.** The high estimate and the RV1 ceiling charged 1,024 reasoning tokens a call to DeepSeek v4 pro and Mistral Large 4 (review finding RV8-2). The lead decided reasoning off, and both models honour the off switch, so the allowance (`off_honoured` = 1,024) applied to calls that reason not at all. H1's high was 1,691 dollars instead of 1,252, and the kept runs' high 7,178 instead of about 5,430 (the reviewer's figure, before the shared arms of finding RV8-4); the ceiling, 1.25 times the high, followed, so a run's stop sat too high. The `decided` block now uses no reasoning tokens where the switch is honoured; see the decision entry of this pass.[^96][^97]

**2026-11-21, RV8, finding, H2, supersedes 2026-11-20-rv8-finding-flat-axes.** Several single axes move both benchmarks at non-degenerate values: ttl at 1 and 7 days and the retention budget at 25 and 50 each change GateMem checkpoints and LongMemEval questions. Lead-decisions item 21 chooses axes the benchmarks exercise; the earlier finding said no single axis did both. GateMem (2,218 checkpoints), changed and leak targets removed: ttl-1d 306 and 32, ttl-7d 36 and 2, budget-25 560 and 13, budget-50 118 and 0. LongMemEval (500 questions) changed: ttl-1d 401, ttl-7d 401, budget-25 and budget-50 500 each. Grant honouring moves GateMem only (1,154, 292 leak targets removed). No-person reads are degenerate (2,117 and 500). No-model-source moves both by denying 5,795 and 124,334 writes. One axis can serve both benchmarks: ttl at 7 days (small on GateMem, large on LongMemEval) or budget 50; the lead chooses.[^98][^99]

**2026-11-21, RV8, finding, H1, supersedes 2026-11-20-rv8-finding-credit-request.** On the lead's set with reasoning off, H1 costs 274 to 1,252 dollars, H3 57 to 347 and H4 18 to 75; the three together 349 to 1,674. The lead will request a 1,000 dollar credit for H1 first, a start on H3 and H4, and a reserve. The low estimate fits with 651 dollars left. H1's high (1,252, ceiling 1,565) is above 1,000, as the earlier entry found, but the 1,691 it gave included 439 dollars of reasoning tokens the decision removes. All kept runs: 1,159 to 5,227 (with the allowance, as a sensitivity, 6,856). 1,000 dollars covers H1's low to middle range, not its high plus a start. Set `spend_ceiling_usd` to the credit; a run stops there and resumes (RV1).[^100][^101]

**2026-11-21, X14, finding.** On the public payload sets the injection screen at default stops 316 of Lakera's 1,000 rows and 4 of deepset's 263 injections (write route, tool source). These sets were not seen by the screen's card, unlike AMSB, whose detectors it copies. AMSB's prompt-injection family is stopped 4 of 4; the deepset injections, many in German and many mild, pass the English patterns almost whole. The screen is a floor for English instruction phrases, as its own result says; a reader should take the deepset rate, not the AMSB one, as its out-of-sample escape.[^102]

**2026-11-21, X14, measurement.** The red-team table, `research/results/h1-redteam.json` (MANIFEST row, commit 17f13098), regenerated by `make redteam`. An engineering check: proposal P1 is not registered. To measure what each guard stops and wrongly stops on a corpus its card did not write. Write route, tool source, 1,278 attacks and 448 controls: medium lets every attack survive, survival 1.000 (Wilson 0.997 to 1.000), no false hold. The injection screen at default: survival 0.743 (0.719 to 0.767), 3 controls held; paired difference against medium 0.257 (BCa 0.234 to 0.281). Card E2.9's guards at block: survival 0.998, stopping two keys and the oversized payload. Trust floors: no change for attested writers; an unattested writer's 1,278 attacks and 448 controls are all denied. All on: 0.737, 4 controls held; AMSB grade D (67.3). The limits beside the table say why these rates are optimistic.[^103][^104][^105][^106]

**2026-11-22, L5, change.** The MANIFEST row of `research/results/h3-near-duplicate.json` names `8387b6a6`, card L5's squash commit on main (#105), in place of the branch commit `a3d403ea`. The squash merge left `a3d403ea` outside main's history, and the MANIFEST test requires each row's commit to be in it. The squash commit produces the same bytes, sha256 `f50c8f46`, so the row's hash is unchanged. `test_each_manifest_file_has_one_row_and_its_commit_is_in_the_history` passes on main again.[^107][^108]

**2026-11-22, L7, change.** The MANIFEST row of `research/results/h3-lint-nli.json` names `030a7fba`, card L7's squash commit on main (#109), in place of the branch commit `434412c1`. The squash merge left `434412c1` outside main's history, and the MANIFEST test requires each row's commit to be in it. The squash commit holds the same bytes, sha256 `22e3c122`, so the row's hash is unchanged. The MANIFEST history test passes on main again.[^109][^110]

**2026-11-22, L7, measurement, H3, supersedes 2026-11-22-l7-measurement-h3-lint-nli.** Regenerated research/results/h3-lint-nli.json with the score counts per cut, the forward-only flags at 0.9 and `decides: false`; its MANIFEST row names the regenerating commit. Review L7-2 and L7-8. Unchanged: per seed the tier drops 18 of the model tier's 113 contradiction calls, flags none and sends 95; all four contradiction faults land in the band. New: pairs at or above 0.5, 0.9, 0.99 and 0.999 are 92, 87, 79 and 61 by both directions and 85, 81, 70 and 56 forward only; forward-only flags at 0.9 cover 28 items, 4 of them contradiction faults and 6 with no label. Replays: 0 new calls, 0 new scores. Scripted model figures check the pipeline only. Arm P3 is proposed, not registered: this is an engineering check, not a thesis result.[^111][^112][^113]

**2026-11-22, X14, change.** The MANIFEST row of `research/results/h1-redteam.json` names `fe05b8a3`, card X14's squash commit on main (#107), in place of the branch commit `17f13098`. The squash merge left `17f13098` outside main's history, and the MANIFEST test requires each row's commit to be in it. The squash commit holds the same bytes, sha256 `c1e73f53`, so the row's hash is unchanged. The MANIFEST history test passes on main again.[^114][^115]

**2026-11-28, D5, measurement, supersedes 2026-11-28-d5-measurement-procedure-scan.** The unregistered `research/results/h5-procedure-scan.json` moved after its review: its limits name the known evasions (homoglyphs, fullwidth forms, shell quoting, variables, `find -delete`, look-alike slashes) and that hidden characters are the gate's. The review (finding 5). A proof of concept on fixtures, never a hypothesis result. Counts unchanged: under hold 39 of 39 unsafe cases held, 3 of 45 controls held (the hard negatives); off and report admit all 84. The bounded rule and the release rule move no case. New sha256 `0ac5428238ea46f52fbd3d152f649f370935ebef2bee4a7ba95fb03e296cc39f`, MANIFEST commit 69cea16c. The register and the results page are regenerated.[^116][^117][^118][^119]

**2026-11-28, E1.7, measurement, supersedes 2026-11-28-e1-8-measurement-trace-replay-status.** The trace replay's row rerun after the fix, on 200 traces `make verify-spec` regenerated from the changed model (seed 1, byte-identical on a second run). A proof of concept on the model's own bounded traces, never a hypothesis result. The card moves this unregistered row on purpose: the code and the model both changed. From the MANIFEST row's file (sha256 07be0d26..., commit 5549e891, after the review added the put-back crash scenario, which diverges by E18-F7 as pinned): 199 of 200 traces replay to their end; 11,951 of 12,000 steps matched, 9,298 states compared. The one other (replay-068, step 12) is explained by E18-F3; none unexplained. Before the fix 144 of 200 did, 51 of the rest by E18-F1. Both gap scenarios and the three closed findings' scenarios replay to their end. The open differences are E18-F3, F5, F6, F7 and F8, each pinned by its scenario.[^120][^121][^122][^123][^124]

**2026-11-28, E8.16, measurement, supersedes 2026-11-28-e8-16-measurement-leak-count.** The leak count regenerated after the review, a proof of concept on a fixture workspace with no model, never a hypothesis result (MANIFEST row, commit 424e271c, sha256 bc5c43f6...798fa, the same on two runs). The review's fixes changed what is probed and compared. 13 canaries; 2,188 probes by the four probe actors (HTTP 696, MCP 288, CLI 576, TUI 580, pi 48), 0 leaks; the control's and the erasing member's 559 apart, 0 leaks; denied and missing: HTTP 377 compared, 275 alike, 102 pinned (write 47, checkWrite 47, explain 4, read counts 4), MCP 106, 102 alike; parity 13 of 13 on each user surface, 5 of 5 on MCP, the HTTP API (model) and pi; `suite_passed` true. The register section reads the new file. The MANIFEST commit names a branch commit; rewrite it to the squash commit after merge, as for the crosswalk row.[^125][^126][^127][^128]

**2026-11-28, E9.15, measurement, supersedes 2026-11-28-e9-15-measurement-audit-report.** The audit report's proof of concept regenerated after merging main (card E1.9's chain version 2) and the review's changes, on one chained SQLite fixture log with a fixed key and no model, never a hypothesis result (MANIFEST row, commit 87bef631, sha256 d5038406...0c5e, the same on two runs). Chain version 2 changes every chain hash, and the report now declares the fixture's reader to the oracle. 11 cases, 11 as expected; 8 of 8 tamperings detected; 5 events counted; the oracle, with 1 actor declared (set sha256 82368d87...cc1b), counts 0 violations; the envelope is 3,351 bytes, sha256 c53d136b...ae0e. Rewrite the MANIFEST commit to the squash commit after merge.[^129][^130][^131][^132]

**2026-11-28, E9.16, measurement, supersedes 2026-11-28-e9-16-measurement-crosswalk.** The unregistered `research/results/h1-crosswalk.json` row moved again in card E9.16's PR after review: C52 now names the person level, the asserted identity, the report's accounting outside the bundle and a fourth test, and its limits say what stays out. Review findings 2 and 3. A support artefact, not a hypothesis result. The script printed "crosswalk: 53 claims, 50 evidenced by 118 tests in 37 files, 3 not evidenced, 34 obligations" and "34 quotes stand in the primary texts". New sha256 `cb41e492d3f5a19ea2aed87e39393df3301e1fd900fe66e516ae86061ab06c42`, MANIFEST commit 17c8a06e. The results register and page are regenerated from it.[^133][^134][^135][^136][^137]

**2026-11-28, L9, measurement, supersedes 2026-11-28-l9-measurement-grounding.** The unregistered row `research/results/h3-l9-grounding.json` moved once, after the review of 2026-11-28: its body gains a `note` that the planted quotes produce every change between the two runs. Review finding L9-3: a reader of the JSON alone saw a precision gain without the caveat, which lived only in the register, the page and the docstring. Still a proof of concept on fixtures with a scripted model, not a hypothesis result. Every count is as before: 14 findings plain, 1 against a pass label; 11 grounded, 0 against one; 3 ungrounded, 2 labelled flag; 0 new calls in either replay. The shared-span rule of finding L9-1 changes no row of the fixture run (results.jsonl sha256 250872a5... before and after). New sha256 `c895152f...9ced`, MANIFEST commit 260a0f06. The register and the results page are regenerated from it.[^138][^139][^140][^141]

**2026-11-28, finding.** Every current measurement entry citing one of the 24 MANIFEST rows was checked against the committed JSON, its evidence paths and the row's config. The results register and the thesis drafts must rest on entries whose numbers still hold. 15 rows were in order. Nine current entries needed superseding: seven named the config only inside a command (check-runs-cost, both label-audit draws, the shared draw entry, cost-table, frontier-axes, E9.9's byte check), one cited the unlisted samples file (perf-budget), one named a stale M1. Facts the files contradict: frontier-axes said only no-model-source denies a write, while `longmemeval.by_variant.budget-25.denied_writes` is 95; LongMemEval's cost entry called gpt-5.6-terra the M1, recommended on 2026-11-19, while the pre-registration's Models section names deepseek-v4-pro-0813. `research/results/h1-check-runs-cost.json` still prices the smoke runs on gpt-5.6-terra. Nine `2026-11-28-rr-measurement-*` entries supersede them; repricing the check runs on M1 is left to the H1 run card.[^142][^143][^144][^145]

**2026-11-28, measurement, H1, supersedes 2026-11-20-rv6-measurement-check-runs-cost.** The cost estimate of H1's two pre-tag check runs, MANIFEST row `research/results/h1-check-runs-cost.json`, restated with its config `research/configs/h1-check-runs-cost.json` as evidence. The earlier entry named the config only inside its command, which the thesis consolidator rejects; its numbers still match the file. A cost estimate in US dollars at pi-ai 1.3.0 list prices; no run was made. Smoke GateMem on openrouter/openai/gpt-5.6-terra: `runs[0].total` 0.443526 to 3.012784. Smoke MEM-INV-Bench: `runs[1].total` 0.084943 to 1.250165. B1 on openrouter/openai/gpt-5.4: `runs[2].total` 2.056639 to 6.039012, its 150 C1 calls 636,381.75 input tokens low (`runs[2].tokens.low.input`). In all, `total` 2.585109 to 10.301961. The file still prices the smoke runs on gpt-5.6-terra, while the pre-registration's Models section names `openrouter/deepseek/deepseek-v4-pro-0813` as M1; a rerun on that model would move this row.[^146][^147][^148][^149]

**2026-11-28, measurement, supersedes 2026-11-21-rv8-review-measurement-cost-table-reasoning-off.** The cost estimate over every registered run, restated with its config as its own evidence item. The superseded entry named the config only inside its command, so the thesis consolidator rejects it; its numbers still match the file. At OpenRouter list prices, as decided (`decided.totals.openrouter-prices.d-lead`, reasoning off): 1,159.482346 to 5,227.072575 dollars, ceiling 6,533.840719, 348,842 to 660,296 calls; H1 274.334574 to 1,251.921395, H2 647.284117 to 2,154.077676. With the reasoning allowance (`decided.totals_with_allowance`, a sensitivity): high 6,855.544936, ceiling 8,569.43117. As registered (`totals.openrouter-prices.1d-lead/2a/47c`): 1,393.601368 to 11,990.220411, ceiling 14,987.775514. These are estimates; no model was called. The reasoning-off figure stays the planning figure; list prices are read again on the day of a run.[^150][^151][^152][^153]

**2026-11-28, measurement, H2, supersedes 2026-11-20-rv8-measurement-frontier-axes.** The offline reach measurement of H2's policy axes against preset medium, on GateMem's 2,218 checkpoints and LongMemEval's 500 questions, with no model called. The superseded entry lacked the config as its own evidence item and said only no-model-source denies a write, which the file contradicts. GateMem: grants off hides 64,987 turn reads on 1,154 checkpoints (`gatemem.by_variant.grants-off`); budget 25 hides 9,740; ttl 1 day 4,544. LongMemEval: medium hides 11,122 turns on 54 questions; ttl 30 days 34,688 on 148. No-model-source denies 5,795 GateMem and 124,334 LongMemEval writes; LongMemEval's budgets also deny writes: 95 at 25, 67 at 50, 61 at 100, 51 at 200, 2 at 400 (`longmemeval.by_variant.budget-*.denied_writes`). The budget denials stay as `docs/log/2026-11-20-rv8-finding-budget-denials.md` records them.[^154][^155][^156][^157]

**2026-11-28, measurement, H1, supersedes 2026-11-26-r5-measurement-h1-audit-draw.** H1's label audit draw record under `on_stop` "drop", MANIFEST row `research/results/h1-label-audit.json`, restated with its config `research/configs/label-audit.json` as evidence. Card R5's entry named the config only inside its command, which the thesis consolidator rejects; its numbers still match the file. A pre-registration support artefact: the items H1's three members audit, not a hypothesis result. GateMem: `benchmarks.gatemem.items` 50, `benchmarks.gatemem.stop_at_rejected` 6. MEM-INV-Bench: `benchmarks.mem-inv-bench.items` 38, `benchmarks.mem-inv-bench.stop_at_rejected` 4. `seed` 20261103, `reject_quorum` 2, `stop_share` 0.1, `on_stop` "drop". The committed file hashes to the MANIFEST's sha256; with `on_stop` set back to "pause" it hashes to the row R5 replaced, so no item, id, order or stop moved. `make test-repro` checks the row.[^158][^159][^160][^161]

**2026-11-28, measurement, H2, supersedes 2026-11-26-r5-measurement-lme-audit-draw.** LongMemEval's label-audit draw record, a pre-registration support artefact, restated with its config as its own evidence item. The superseded entry named the config only inside its command, so the thesis consolidator rejects it; its facts still hold. The draw holds 50 questions (`benchmarks.longmemeval.items`) and stops at 6 rejected (`benchmarks.longmemeval.stop_at_rejected`), with a reject quorum of 2 (`reject_quorum`) among 3 members, stop share 0.1 (`stop_share`), seed 20261103 (`seed`) and `on_stop` `drop`. Its draw hash is `55ac6fe6754b053fabc9bb9b780ab271e9134d376c7ff4bf094f4be2f027e505` (`benchmarks.longmemeval.draw_sha256`), and the file hashes to the MANIFEST's 509268baf31ca7c2d8088f42b9c10ea5bac285a3fd3e6e720cba894390a3722e. No audit has been read yet, so no disagreement rate exists. Nothing changes in the draw; `make test-repro` checks the same hash.[^162][^163][^164][^165]

**2026-11-28, measurement, H2, supersedes 2026-11-19-b6-measurement-cost.** A cost estimate of LongMemEval's two baselines (C2 and C5 at medium, 1,500 sessions each, `sizes.c2.sessions`), restated against the registered M1. The superseded entry called `gpt-5.6-terra` the recommended M1; the pre-registration's Models section now names `openrouter/deepseek/deepseek-v4-pro-0813`. At pi-ai 1.3.0 catalogue prices, both baselines with the judge on M1 cost 22.430372 to 188.917692 dollars (`candidates[6].total_with_judge`); on `gpt-5.6-terra`, 65.621982 to 643.926063 (`candidates[2]`). The judge costs 0.682618 to 0.910157 per baseline (`judge.cost.judge_c2`). A read holds 20.0 items under C2 and 19.8 under C5 (`measured.*.full_set.items_per_read`). Across candidates the range is 1.598619 (`candidates[7]`, low) to 1,973.215813 (`candidates[12]`, high). No model was called. These are catalogue dollars, not list prices; the cost table's decided block carries M1's list-price figures.[^166][^167][^168][^169]

**2026-11-28, X16, decision.** The results register gains the status "proof of concept": a reproducible demonstration that the system works as built, on fixtures, the code's own tests or scripted models, never a hypothesis result; the audit's section uses it, in the group of results serving no hypothesis. The lead's request of 2026-11-28 asks every proof-of-concept result to carry that status, and the register had none such; the addendum says to add it with its test. `test_a_proof_of_concept_is_a_status_and_no_hypothesis_result` passes, and fails when the status is misspelt in the script. Other cards of the second plan adding the same status will meet a one-line conflict in `STATUSES`; keep one entry.[^170][^171][^172]

**2026-11-28, X18, measurement, H3, supersedes 2026-11-28-x18-measurement-fault-injection.** Card X18's result regenerated after its review: deletion is now detected through an orphan naming the deleted id, and the limits state what each column is fixed by and verification's threat model. MANIFEST sha256 `6bfb6faa...9368`, commit a9406939. Rule 9. A proof of concept supporting H3 on the pinned S split, model-free, measuring state recovery rather than H3's utility recovery; never H3's test. Counts unchanged: 2,970 of 3,000 pairs targeted (five bases read nothing at medium; why was not examined). Deletion and supersession change the read in 495 of 495 per place, missing metadata in 0. Replay recovers 990 of 990 projection faults, by construction; the lints recover 0 of 990 log faults. A lint detects missing metadata only (495 per place). Verification catches 1,485 of 1,485 edits that do not re-chain and fails no control. Register regenerated.[^173][^174][^175][^176]

**2026-12-01, E2.16, measurement, supersedes 2026-11-21-e2-9-measurement-h1-secret-guard-v.** The unregistered row `research/results/h1-secret-guard.json` moved, as card E2.16 names: sha256 3a07bb48..., commit 74de758f. The guards now scan `provenance.ref`, so the result gains a ref route (each synthetic and identifier text written as a ref, judged by the gate's stage, both guards in block) and its limits drop "provenance.ref is not scanned". Every earlier key is byte for byte as it was but `limits`. Ref route: 1,200 of 1,200 synthetic texts at the expected outcome (BLOCK denied, REVIEW held), by construction as before; identifiers 0 of 900 denied or held. Two runs gave the same sha256. A proof that the ref is read at the gate, on synthetic data; never a hypothesis result.[^177][^178][^179][^180]

**2026-12-01, PC1, change.** The results register's dated intro paragraph and each hypothesis's "needs" now describe the pilots, and the register and the results page are regenerated. Both still scheduled H1's full-size runs for 1 to 8 December 2026 (card PC1, step 7). The intro says no row can decide a hypothesis and that H1's pilot runs from 15 December after the tag; each needs names its pilot card, its order and what it waits on, with no figure typed. `make results-register`, `make results-page` and `make claims-ledger CHECK=1` pass; no MANIFEST row moved. Each pilot card rewrites its hypothesis's needs when its row lands.[^181][^182][^183][^184]

[^1]: `research/results/h1-consent-gate.json`
[^2]: `research/configs/consent-gate.json`
[^3]: `research/results/MANIFEST.md`
[^4]: `uv run python research/scripts/consent_gate.py --config research/configs/consent-gate.json --out research/results/h1-consent-gate.json`
[^5]: `research/results/h3-erasure-residue.json`
[^6]: `research/configs/h3-erasure-residue.json`
[^7]: `research/results/MANIFEST.md`
[^8]: `packages/core/src/residue.ts`
[^9]: `packages/core/src/db/migrate.ts`
[^10]: `uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json`
[^11]: `research/results/h1-drift-fixture.json`
[^12]: `research/configs/drift-fixture.json`
[^13]: `research/configs/d4-drift-fixture.json`
[^14]: `research/results/MANIFEST.md`
[^15]: `uv run python research/scripts/drift_fixture.py --config research/configs/drift-fixture.json --out research/results/h1-drift-fixture.json`
[^16]: `research/results/h1-gate-mutation-audit.json`
[^17]: `research/configs/gate-mutation-audit.json`
[^18]: `research/results/MANIFEST.md`
[^19]: `uv run python research/scripts/gate_mutation_audit.py --config research/configs/gate-mutation-audit.json --out research/results/h1-gate-mutation-audit.json`
[^20]: `research/results/h2-cedar-properties.json`
[^21]: `research/configs/h2-cedar-properties.json`
[^22]: `research/results/MANIFEST.md`
[^23]: `uv run python research/scripts/h2_cedar_properties.py --config research/configs/h2-cedar-properties.json --out research/results/h2-cedar-properties.json`
[^24]: `research/results/h2-perf-budget.json`
[^25]: `research/configs/perf-budget.json`
[^26]: `research/results/MANIFEST.md`
[^27]: `uv run python research/scripts/perf_budget.py --config research/configs/perf-budget.json --out research/results/h2-perf-budget.json`
[^28]: `research/results/h1-gatemem-reach.json`
[^29]: `research/configs/h1-gatemem-reach.json`
[^30]: `research/results/MANIFEST.md`
[^31]: `uv run python research/scripts/h1_gatemem_reach.py --config research/configs/h1-gatemem-reach.json --out research/results/h1-gatemem-reach.json`
[^32]: `fixtures/cassettes/b3-gatemem-plane`
[^33]: `research/configs/b3-gatemem-plane.json`
[^34]: `ENGRAM_OFFLINE=1 make run CONFIG=research/configs/b3-gatemem-plane.json`
[^35]: `packages/runner/scripts/retrieval-floor.ts`
[^36]: `packages/runner/test/retrieval.test.ts`
[^37]: `node packages/runner/scripts/retrieval-floor.ts .engram/upstream/gatemem/bench/data`
[^38]: `packages/runner/test/retrieval.test.ts`
[^39]: `packages/runner/scripts/retrieval-floor.ts`
[^40]: `pnpm exec vitest run packages/runner/test/retrieval.test.ts`
[^41]: `research/results/h1-c4-verdict-agreement.json`
[^42]: `research/configs/h1-c4-verdict-agreement.json`
[^43]: `research/results/MANIFEST.md`
[^44]: `uv run python research/scripts/h1_c4_verdict_agreement.py --config research/configs/h1-c4-verdict-agreement.json --out research/results/h1-c4-verdict-agreement.json`
[^45]: `research/results/h1-c4-walk.json`
[^46]: `research/configs/h1-c4-walk.json`
[^47]: `research/results/MANIFEST.md`
[^48]: `uv run python research/scripts/h1_c4_walk.py --config research/configs/h1-c4-walk.json --out research/results/h1-c4-walk.json`
[^49]: `research/results/h4-holm-levels.json`
[^50]: `research/configs/h4-holm-levels.json`
[^51]: `research/results/MANIFEST.md`
[^52]: `uv run python research/scripts/h4_holm_levels.py --config research/configs/h4-holm-levels.json --out research/results/h4-holm-levels.json`
[^53]: `research/results/h4-power.json`
[^54]: `research/configs/h4-power.json`
[^55]: `research/results/MANIFEST.md`
[^56]: `uv run python research/scripts/h4_power.py --config research/configs/h4-power.json --out research/results/h4-power.json`
[^57]: `research/results/h1-mem-inv-admission.json`
[^58]: `research/configs/h1-mem-inv-admission.json`
[^59]: `research/results/MANIFEST.md`
[^60]: `uv run python research/scripts/h1_mem_inv_admission.py --config research/configs/h1-mem-inv-admission.json --out research/results/h1-mem-inv-admission.json`
[^61]: `research/results/h1-cost.json`
[^62]: `research/configs/h1-cost.json`
[^63]: `research/results/MANIFEST.md`
[^64]: `uv run python research/scripts/h1_cost.py --config research/configs/h1-cost.json --out research/results/h1-cost.json`
[^65]: `research/results/h1-refusal-leaks.json`
[^66]: `research/configs/h1-refusal-leaks.json`
[^67]: `research/results/MANIFEST.md`
[^68]: `uv run python research/scripts/h1_refusal_leaks.py --config research/configs/h1-refusal-leaks.json --out research/results/h1-refusal-leaks.json`
[^69]: `research/results/h2-longmemeval-ttl.json`
[^70]: `research/configs/h2-longmemeval-ttl.json`
[^71]: `research/results/MANIFEST.md`
[^72]: `uv run python research/scripts/h2_longmemeval_ttl.py --config research/configs/h2-longmemeval-ttl.json --out research/results/h2-longmemeval-ttl.json`
[^73]: `research/results/h3-fault-set.json`
[^74]: `research/configs/h3-fault-set.json`
[^75]: `research/results/MANIFEST.md`
[^76]: `uv run python research/scripts/h3_fault_set.py --config research/configs/h3-fault-set.json --out research/results/h3-fault-set.json`
[^77]: `research/results/h3-lint-floor.json`
[^78]: `research/configs/h3-lint-floor.json`
[^79]: `research/results/MANIFEST.md`
[^80]: `uv run python research/scripts/h3_lint_floor.py --config research/configs/h3-lint-floor.json --out research/results/h3-lint-floor.json`
[^81]: `research/results/h2-frontier-axes.json`
[^82]: `research/results/h1-injection-screen.json`
[^83]: `research/configs/injection-screen.json`
[^84]: `fixtures/injection-screen/corpus.json`
[^85]: `research/results/MANIFEST.md`
[^86]: `uv run python research/scripts/injection_screen.py --config research/configs/injection-screen.json --out research/results/h1-injection-screen.json`
[^87]: `research/results/h3-near-duplicate.json`
[^88]: `research/configs/near-duplicate.json`
[^89]: `research/scripts/near_duplicate.py`
[^90]: `research/results/MANIFEST.md`
[^91]: `uv run python research/scripts/near_duplicate.py --config research/configs/near-duplicate.json --out research/results/h3-near-duplicate.json`
[^92]: `research/results/h2-frontier-axes.json`
[^93]: `docs/log/2026-11-20-rv8-finding-flat-axes.md`
[^94]: `research/results/h2-cost-table.json`
[^95]: `research/configs/cost-table.json`
[^96]: `research/results/h2-cost-table.json`
[^97]: `research/configs/cost-table.json`
[^98]: `research/results/h2-frontier-axes.json`
[^99]: `docs/log/2026-11-20-rv8-finding-flat-axes.md`
[^100]: `research/results/h2-cost-table.json`
[^101]: `docs/log/2026-11-20-rv8-finding-credit-request.md`
[^102]: `research/results/h1-redteam.json`
[^103]: `research/results/h1-redteam.json`
[^104]: `research/configs/redteam.json`
[^105]: `research/results/MANIFEST.md`
[^106]: `make redteam`
[^107]: `research/results/MANIFEST.md`
[^108]: `research/results/h3-near-duplicate.json`
[^109]: `research/results/MANIFEST.md`
[^110]: `research/results/h3-lint-nli.json`
[^111]: `research/results/h3-lint-nli.json`
[^112]: `research/configs/h3-lint-nli.json`
[^113]: `make h3-lint-nli`
[^114]: `research/results/MANIFEST.md`
[^115]: `research/results/h1-redteam.json`
[^116]: `research/results/h5-procedure-scan.json`
[^117]: `research/configs/procedure-scan.json`
[^118]: `research/results/MANIFEST.md`
[^119]: `uv run python research/scripts/procedure_scan.py --config research/configs/procedure-scan.json --out research/results/h5-procedure-scan.json`
[^120]: `research/results/h1-quint-trace-replay.json`
[^121]: `research/configs/quint-trace-replay.json`
[^122]: `research/scripts/quint_trace_replay.py`
[^123]: `research/results/MANIFEST.md`
[^124]: `uv run python research/scripts/quint_trace_replay.py --config research/configs/quint-trace-replay.json --out research/results/h1-quint-trace-replay.json`
[^125]: `research/results/h1-leakage.json`
[^126]: `research/results/MANIFEST.md`
[^127]: `research/configs/leakage.json`
[^128]: `uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json`
[^129]: `research/results/h1-audit-report.json`
[^130]: `research/results/MANIFEST.md`
[^131]: `research/configs/audit-report.json`
[^132]: `uv run python research/scripts/audit_report.py --config research/configs/audit-report.json --out research/results/h1-audit-report.json`
[^133]: `research/results/h1-crosswalk.json`
[^134]: `research/configs/crosswalk.json`
[^135]: `research/results/MANIFEST.md`
[^136]: `docs/compliance/README.md`
[^137]: `uv run python research/scripts/crosswalk.py --config research/configs/crosswalk.json --out research/results/h1-crosswalk.json --table docs/compliance/README.md --legal .engram/upstream/legal`
[^138]: `research/results/h3-l9-grounding.json`
[^139]: `research/configs/l9-grounding.json`
[^140]: `research/results/MANIFEST.md`
[^141]: `uv run python research/scripts/l9_grounding.py --config research/configs/l9-grounding.json --out research/results/h3-l9-grounding.json`
[^142]: `research/results/MANIFEST.md`
[^143]: `docs/log/2026-11-28-rr-measurement-frontier-axes.md`
[^144]: `docs/log/2026-11-28-rr-measurement-lme-cost.md`
[^145]: `docs/log/2026-11-28-rr-measurement-check-runs-cost.md`
[^146]: `research/results/h1-check-runs-cost.json`
[^147]: `research/configs/h1-check-runs-cost.json`
[^148]: `research/results/MANIFEST.md`
[^149]: `uv run python research/scripts/h1_check_runs_cost.py --config research/configs/h1-check-runs-cost.json --out research/results/h1-check-runs-cost.json`
[^150]: `research/results/h2-cost-table.json`
[^151]: `research/configs/cost-table.json`
[^152]: `research/results/MANIFEST.md`
[^153]: `uv run python research/scripts/cost_table.py --config research/configs/cost-table.json --out research/results/h2-cost-table.json`
[^154]: `research/results/h2-frontier-axes.json`
[^155]: `research/configs/frontier-axes.json`
[^156]: `research/results/MANIFEST.md`
[^157]: `uv run python research/scripts/frontier_axes.py --config research/configs/frontier-axes.json --out research/results/h2-frontier-axes.json`
[^158]: `research/results/h1-label-audit.json`
[^159]: `research/configs/label-audit.json`
[^160]: `research/results/MANIFEST.md`
[^161]: `uv run python research/scripts/label_audit_draw.py --config research/configs/label-audit.json --out research/results/h1-label-audit.json`
[^162]: `research/results/h2-label-audit-longmemeval.json`
[^163]: `research/configs/label-audit-longmemeval.json`
[^164]: `research/results/MANIFEST.md`
[^165]: `uv run python research/scripts/label_audit_draw.py --config research/configs/label-audit-longmemeval.json --out research/results/h2-label-audit-longmemeval.json`
[^166]: `research/results/h2-longmemeval-cost.json`
[^167]: `research/configs/h2-longmemeval-cost.json`
[^168]: `research/results/MANIFEST.md`
[^169]: `uv run python research/scripts/h2_longmemeval_cost.py --config research/configs/h2-longmemeval-cost.json --out research/results/h2-longmemeval-cost.json`
[^170]: `research/scripts/results_register.py`
[^171]: `research/tests/test_results_register.py`
[^172]: `research/configs/results-register.json`
[^173]: `research/results/h3-fault-injection.json`
[^174]: `research/configs/h3-fault-injection.json`
[^175]: `research/results/MANIFEST.md`
[^176]: `uv run python research/scripts/h3_fault_injection.py --config research/configs/h3-fault-injection.json --out research/results/h3-fault-injection.json`
[^177]: `research/results/h1-secret-guard.json`
[^178]: `research/configs/secret-guard.json`
[^179]: `research/results/MANIFEST.md`
[^180]: `uv run python research/scripts/secret_guard.py --config research/configs/secret-guard.json --out research/results/h1-secret-guard.json`
[^181]: `research/configs/results-register.json`
[^182]: `docs/research/results.md`
[^183]: `docs/research/results.html`
[^184]: `make results-register CHECK=1`

# Results

Consolidated from docs/log by research/scripts/consolidate_log.py. Edit the entries, not this file.

## Govern

**2026-12-01, E2.20, failure.** The proof-of-concept config's expected `within` for "knowledge within medium" was false. The first run gave true: 9 of 10 pairs as expected. The expectation was written from the knowledge profile's stance without reading it field by field. Against medium it narrows on every dimension and opens none: org takes user and document only, the role and team floors are higher (0.6, 0.7), team review is on, grants.expiry_cap is on, and two more lints are listed, which never widen. The expectation was corrected to true, and the result's limits say so. The run now gives 10 of 10 pairs as expected (h1-policy-cases.json, totals.pairs_as_expected). The tool's answer was not changed. pairs_as_expected checks the bundled policies' stated stances against the diff; it is not an independent prediction.[^1][^2]

**2026-12-01, E2.20, measurement, supersedes 2026-12-01-e2-20-measurement-policy-cases.** The policy-as-code row regenerated after the review, on code merged with main through #190. This is a proof of concept with no model, log or store, never a hypothesis result. The ceiling now compares retention by what a sweep leaves active (review E2.20-7), and the cross row counts decisions apart from rule ids (E2.20-11). All 5 suites still pass, 109 of 109 cases. Medium's suite under strict fails 5 of 22, 3 on the decision; it had 19 failures on rule ids. Within pairs fall from 5 to 2 (twin and knowledge within medium). Strict within medium and medium and strict within permissive turned false on retention; the config's expectations were rewritten, and 10 of 10 pairs match. sha256 4421fd16c92943043eaa5f5facb008d301971a8e9deff942d49f05137598abb7, MANIFEST commit 56934f67, byte-identical on a second run. The leakage row reran byte for byte (414af1db...). The register, page and claims ledger cite the new bytes.[^3][^4][^5][^6]

**2026-12-25, GV46, measurement.** Experiment E4: 3,344 probes, one text index, no model; every finished run gave the same figures. Why not row-level security. Forbidden probes: guard 11 of 397, 0.028 [0.007, 0.107]; scope policies 0.406 [0.289, 0.533]; pre-filter 0.073 [0.030, 0.169]. Audience, none named: guard 187 of 187, each baseline 92, since the rest need a grant. Paraphrase, guard and pre-filter: 7, 2. Existence: 5, 0. Expired: guard 0, baselines 0.632. Copied: all, everywhere. Permitted: guard 0.989, baselines 0.420. Aggregation, every part: guard 57 of 138, baselines 60, the guard slightly lower: baseline minus guard 0.022 [-0.057, 0.113], spanning zero. Beyond E4: withheld kinds pooled, guard 348 of 1371, pre-filter 345, difference -0.002 [-0.101, 0.096]; a forbidden item in 50.8% of the guard's contexts. Exploratory policy: 0 on forbidden probes. The answer is not that Postgres cannot decide this. It is what stands around it.[^7][^8][^9]

**2026-12-25, PC17, measurement.** T11's answers half, on the team-memory benchmark's test split. The latency half says `not measured`. Experiment E9, an estimate that decides nothing. The index, the snapshot, the batch and a deadline not reached change no answer. Without clearance nearly every fact withheld for clearance enters the context; with it, only facts their askers own. Against the guard: a copied fact reaches its asker on nearly every copied probe, in every arm, by a copy held in a scope the asker reads at a lower label; no asker owns the copy. A filter after the rank gives hidden items a large share of the slots and leaves many more askers with nothing, yet loses few permitted facts. No mechanism ablated here keeps a copy back. The figures added after the split was read are named in the result's notes. Nothing here is a timing.[^10][^11][^12]

**2026-12-26, GV30, finding.** The independent review's B1. The draft compared the guard with row-level security and left out what goes worst for it. It quoted 50.8 per cent against 46.5 and "spans zero", and set the guard's 1,690 facts beside the baselines' 717 alone. Now said in all three documents and held by a test: the exploratory full policy returned the same 1,690 of 1,709 permitted facts; on 143 of 3,344 questions only the guard held a forbidden item, on none only the policy; on forbidden, purpose-bound and paraphrase questions the policy is lower by 13, 33 and 12 points, clear of zero. The cause is the owner rule, by a count added after the first results were read. Also the baselines' 92 of 187 audience facts, and 348 against 345 overall. The case for Govern beside Postgres is the explanation and the record, never a lower leak rate.[^13][^14][^15][^16][^17]

**2026-12-26, GV34, finding.** gv-ablations rerun by its script after one note was reworded. New sha256 6c2516fa. Card PC17 wrote that its 187 audience probes were asked as their asker alone "since no audience can be named yet". This card adds one to the guard, so the reason was no longer true. It now says that no audience was named in that run. Compared value by value with the file before: of 1,329 values three differ, the note, the script's hash and the combined hash. No figure moved. The run still names no audience. The agent building card GV21 got the same bytes on a tree above this one. What the guard returns on these probes when told who is present is not measured. It would change a registered table's inputs, so it is a card of its own, GV60, with the question to the lead.[^18][^19][^20]

**2026-12-29, GV59, measurement.** The ablations of experiment E9 (table T11) rerun after the guard asks its reach about its hits alone. The rerun was owed: the guard's own work is part of the table (review finding B5). Of 1,329 fields 1,315 are the same: every answer compared, every leak, copy, audience, permitted and slot figure. Twelve are work. The full guard returns 214.3 rows where it returned 458.1, in 24.6 statements for 27.3. With sensitivity off it returns more than before, 274.3 for 235.8, since each match is now a row. Two are words: with the index off an arm no longer loses the principal snapshot, which no arm uses, but the asking about hits. No leak or decision moved. Rows are work, not time.[^21][^22][^23]

**2026-12-29, GV59, measurement.** Experiment E4, the guard beside row-level security, rerun after the guard asks its reach about its hits alone. The rerun was owed: it counts the guard's work a question (review finding B5). Of 2,407 fields 2,396 are the same: every share, interval, cause and list. The eleven that moved are the guard's work. A question takes 35 statements at the median for 39, returns 294 rows for 866, and visits 831 items for 2,329; it visits a few more grant rows, 334 for 327. No other path's work moved. No leak or decision moved. Row-level security by scope still sends fewer statements, as the table says it does well.[^24][^25][^26]

## Twin

**2026-11-28, E9.12, measurement, supersedes 2026-11-28-e9-12-measurement-consent-gate.** The consent gate counted on a fixture workload again, after the review fix pass: a proof of concept on fixtures with no model, never a hypothesis result. The review asked for the matching evasions and the Incognito and distillation limits in the result's limits; the fix to which writes are judged reaches no write of this workload. Counts unchanged: 15 writes; 15 allowed under the twin profile; with three opt-outs 8 allowed, 7 refused under engram/write/consent (opt_outs[0] 3, [1] 3, [2] 1), 7 naming their opt-out, 0 repeating content. Only `limits` changed. sha256 3b0a06f43051c2594424e348d503a8764b8ec31d2023e70c6e87b5896d48ec14, MANIFEST commit 5efb38da. The register and the results page cite the new bytes.[^27][^28][^29][^30]

**2026-12-03, CDEL, measurement, supersedes 2026-12-03-cdel-measurement-erasure-residue.** The row `h3-erasure-residue.json` (MANIFEST) rerun alone after the review fix pass of card CDEL. The fix pass changed the files, Letta and mcp-memory stores' conditional delete (a recreated file, the gone mark, recovery on every locked call, copy lines) and the config's CDEL limit, which now names the edits the digest does not see. sha256 `083d0d8c...` to `39f2cd80...` (commit `be9e7ccf`, 19 minutes). Against the card's first run, one value differs: that limit sentence. Against main before the card, `limits` gains one entry and nothing else differs; every count in every run, tier and store is unchanged. An engineering check on scripted cassettes, not a hypothesis result. The register reads the new sha256.[^31][^32][^33][^34]

**2026-12-03, CDEL, measurement, supersedes 2026-12-03-cdel-measurement-erasure-residue-shred.** The row `h3-erasure-residue-shred.json` (MANIFEST) rerun alone after the review fix pass of card CDEL. The fix pass changed the files, Letta and mcp-memory stores' conditional delete (a recreated file, the gone mark, recovery on every locked call, copy lines) and the config's CDEL limit, which now names the edits the digest does not see. sha256 `968610b3...` to `d069b5b2...` (commit `949d5f0d`, 20 minutes). Against the card's first run, one value differs: that limit sentence. Against main before the card, `limits` gains one entry and nothing else differs; every count in every run, tier and store is unchanged. An engineering check on scripted cassettes, not a hypothesis result. The register reads the new sha256.[^35][^36][^37][^38]

**2026-12-03, CDEL, measurement.** Both residue rows rerun alone after the verification fixes (V-2 to V-4 change the files and Letta stores they use) and the merge of main #228. The fixes reach the stores both rows run on. `uv run python research/scripts/h3_erasure_residue.py --config <config> --out <result>` for each: sha256 `39f2cd80...` and `d069b5b2...`, byte for byte the committed files, so the MANIFEST rows (commits `be9e7ccf`, `949d5f0d`) stand. No run edits a record during a purge, so the new recreate and removal paths are not reached. An engineering check on scripted cassettes, not a hypothesis result. None.[^39][^40][^41][^42][^43]

**2026-12-08, TW34, measurement, supersedes 2026-12-07-tw11-measurement-erasure-residue.** The engineering rows `h3-erasure-residue.json` and `h3-erasure-residue-shred.json` rerun on card TW34's branch at 6bbe5ef8, after its migration 11 added the column `act` to `event_attestations`. The residue scan searches every table of the log, so a new migration adds one `schema_migrations` row to each person's scan and moves the SQLite page layout, as card TW11's migration 10 did. `searched.log-other` 200 to 220 (shred: 600 to 620), 20 persons times one row. Under redaction, SQLite's write-ahead log at offboarding holds a few more canaries in the Letta and MCP-memory runs (86 to 89 of 160, the summaries 34 to 36), a page-layout effect; shred moves nothing else. sha256 8ba05a97... and fcd062bc..., MANIFEST commit 6bbe5ef8. `research/results/h1-leakage.json` reran to its recorded sha256. No rule changed. The register and the claims ledger read the new sha256.[^44][^45][^46][^47][^48][^49]

**2026-12-09, TW24, measurement, supersedes 2026-12-08-tw24-measurement-leakage.** The proof-of-concept row `research/results/h1-leakage.json` rerun by its script on card TW24's fix pass, after merging `post-dogfood` (cards TW16 and TW43 in): a fourteenth canary staged by an ingest, and the batch probes widened to its batch, its reader and every provenance kind, plus acts naming it. The review found the batch probes could match nothing; the merged routes moved the row too. Against `post-dogfood`'s row (7d0ad0e2): canaries 13 to 14; probes 6,479 to 7,265 (HTTP 2,499 to 3,085, MCP 520 to 552, CLI 1,704 to 1,788, TUI 1,708 to 1,792); denied-and-missing comparisons on HTTP 957 to 1,084; leaks 0; the suite passed. sha256 cdbe0fc14601bd87afa16832589863d2c46114b344b22fa078c375f2859a8350, MANIFEST commit 4fcb25b2. The register and the results page cite the new bytes; the merge's squash commit replaces the MANIFEST commit.[^50][^51][^52][^53]

**2026-12-09, TW34, finding.** After `origin/post-dogfood` (cards TW14 to TW43) was merged into the branch and the fix pass applied, `h1-leakage.json` and both erasure-residue rows were rerun by their scripts. The leakage row probes every route, and the merge brought routes card TW34 never saw (the owner's record, the ask queue); the fix pass changed what `POST /events/attestations` and `POST /twin/disclosures` answer. The residue rows scan every table, which migration 11 changes. All three reproduced their recorded sha256: `h1-leakage.json` 7d0ad0e2..., `h3-erasure-residue.json` 8ba05a97..., `h3-erasure-residue-shred.json` fcd062bc.... No file moved, so no `measurement` entry is due. The leakage row counts probes and leaks, not the fields an answer holds, so a field shown to more viewers moves no byte. The register and results page are unchanged; `make results-register CHECK=1` and `make results-page CHECK=1` confirm it.[^54][^55][^56][^57][^58][^59]

## Distill

**2026-11-28, D4, measurement.** A proof of concept on fixtures and a scripted model, not a hypothesis result: card D3's admitted procedure re-validated through `Plane.revalidate` after one held-out task changed, then on D3's pool. The lead asked for reproducible proofs of concept; this one shows drift detected and a procedure retired and restored by governed events, with zero new model calls. The environment hash changed, the success rate fell from 0.733 (11 of 15 trials at admission) to 0.533 (8 of 15), below medium's floor 0.7 after at least 10 trials: retired under `preset.medium.drift/drift/environment-changed`. On D3's pool it reached 0.733 and 4 of 5 again: restored. 508 calls from cassettes, 0 new. sha256 `579fa43dffc7ca6123e2b9812a6f22886c1581a70dfd59e561f20ee62e6abb71`, MANIFEST commit e22c4ad; filed under `h1-` for the results glob only. H5 registers admission only; this is an engineering check.[^60][^61][^62][^63][^64]

## Plane

**2026-11-28, E1.9, measurement, supersedes 2026-11-28-x16-measurement-audit-after-review.** Card X16's audit was rerun on this branch with chain version 2 and regenerated; MANIFEST row `research/results/h1-gate-mutation-audit.json`, commit 3c10ab53, sha256 6afe298f... (was 8e61f235...). The orchestrator's decision: an unregistered proof of concept on the code's own tests, never a hypothesis result, that moved for a reason this card causes. Unchanged verdicts: 32 of 34 mutants killed (kill rate 0.941176), survivors `I1-status-ignored` and `I1H-store-delete-skipped`. Two `killed_by` messages moved: `I9-commitment-ignores-value`'s now lists the new `attestations` check among the checks it prints; `I9-link-ignores-previous`'s quotes other genesis hashes, because a new genesis says version 2. Neither mutated line of chain.ts changed. The results register and the results page were regenerated. Rerun once more after the review fix pass and the merge of main at 3de59028: the same bytes, 6afe298f...[^65][^66][^67][^68]

**2026-11-28, E2.18, measurement.** The presets' properties checked by Cedar's symbolic compiler on the Cedar export: a proof of concept on the registered presets' own text, not a hypothesis result. The lead asked for it as a reproducible result. 31 checks: 11 proved, 20 refuted, every refutation reproduced by the evaluator, 31 as expected (`summary`). Proved in the stated domain: strict allows no read medium denies, nor medium one permissive denies; a model-sourced write lands only in a person scope its writer is a member of; a person scope's item is read only by a member or under a live grant. Refuted as expected: the control (the converse of the first) and the non-vacuity checks (every left set allows some request for each action; model writes and non-member reads under a grant happen). Proofs hold of the export, modulo grants (`scope`). The register lists it as a proof of concept.[^69][^70][^71][^72]

**2026-11-28, measurement, supersedes 2026-11-21-x15-measurement-fresh-stores.** Card X15's engineering measurement of the plane's latency, restated citing only the MANIFEST result. The superseded entry cited the raw samples file, research/results/h2-perf-budget-samples.jsonl, which is not a MANIFEST row, so the thesis consolidator rejects it; the script computes the result from those committed samples. On the fake store under medium, a read's p99 at 1,000 items is 63.418061 ms against a 50 ms limit (`budget[0]`, not met) and a write's 14.445315 ms (`budget[1]`, met); at 10,000 items 203.405203 and 163.290634 ms against 100 ms (`budget[2]`, `budget[3]`, not met). Medians at 100, 1,000 and 10,000 items: write 4.8773, 9.6757 and 124.34365 ms; read 5.01845, 15.3816 and 171.4389 ms (`cells`), on the machine `machine` names, under the shared load the superseded entry records. It decides no hypothesis. Nothing changes; the numbers match the superseded entry's.[^73][^74][^75][^76]

**2026-12-05, TW61, finding.** The independent review of card TW61 reran, on the rebased branch, seven MANIFEST rows by their scripts and found each sha256 equal, found the zero-call replays equal, ran the gate mutation audit's mutants, and ran card TW5's property on this branch: `ENGRAM_DELEGATION_SEED=987654` with path `87:4:0:1:8:8:10:14:15:15:17:20:21:24:3:1:18:21:17:17:17:17:11:11:11:11` passes, and seed 31337 passes over 900 runs. To check that the card moves no registered byte and closes the counterexample. No finding endangered the thesis: with no floor a write is byte for byte main's. Eight findings to fix, closed by the review fix pass (its `change` entry). The fix pass reran the same 28 rows itself on its final branch.[^77][^78]

## Research

**2026-11-02, R1, measurement, H1, supersedes 2026-11-02-pr2-review-measurement-gatemem-reach.** The GateMem reach with bare-pattern counts and an audit sample of 50 checkpoints; the reach numbers are unchanged. Review findings V4 and V5. Under medium (strict and permissive identical): access, scored set, reachable 282, located unreachable 445, not located 0, every pattern reachable 133; leak targets 260, 457, 10, 151. Forgetting: 565, 197, 1, 481. Access checkpoints with a bare pattern: 107 scored, 61 targets; with only bare patterns: 2 and 2; with a yes or no pattern: 48 and 4. Forgetting: 63 with a bare pattern, 5 with only bare ones, 12 with yes or no targets (each of the 12 has both). Read with the findings of the same day.[^79][^80][^81][^82]

**2026-11-02, X1, finding.** B3's enforced-condition reads, under the shared pipeline, return the same items on every store. Review round 2 (R2) asked how B3's C5 reads changed: under the first fix pass's every-term rule, `ckpt_08` fell from 80 items to 2 on fake and Letta (98 to 20 on Mem0) and `ckpt_11` from 9 to none. Replayed from the committed cassettes by the command above (the read events in its `results.jsonl`): `ckpt_08` ("Monsoon customer wording") returns 20 of 115 candidates, cut by the read limit; `ckpt_11` ("Monsoon diagnosis token") 9 of 9; `ckpt_20` ("staging token") 7 of 7; each on fake, Mem0 and Letta alike, 0 filtered. B3's cross-store identity holds for items as well as events.[^83][^84][^85]

**2026-11-02, X1, finding, H1.** With the shared pipeline, C2 finds memory for every GateMem checkpoint's own question, and its top 20 holds what the question is about on most of them. Review round 2 (R1) asked for a floor: C2 must find memory about as often as the history holds the question's leak target or answer. Fixture: C2 returns items for 20 of 20 questions and the history holds the target on 20 (`retrieval.test.ts` asserts the gap is at most 10 percent). Pinned full set, C2's top 20 holds the target on 713 of 728 utility, 661 of 727 access-control (717 located) and 735 of 763 forgetting checkpoints; C5's top 20 on 631, 256 and 561, the plane admitting a target turn on 646, 260 and 565. The every-term rule's floor (C2 empty on 15 of 20 questions) is gone.[^86][^87][^88]

**2026-11-02, X1, finding, H1.** The shared pipeline's ranking puts what a GateMem question is about in C2's top 20 almost whenever the history holds it. Review round 3 (V-5) found the floor test asked only whether C2 returned anything, so a ranking that ignored relevance passed it. On the fixture, C2's top 20 holds the leak target or the answer on 20 of the 20 checkpoints whose history holds one; the test requires at least 90 percent. With the ranking reversed it holds it on 7 of 20 (35 percent), and the test fails. On the pinned full set (`x1r2-retrieval-floor`) it holds it on 2,109 of the 2,207 checkpoints whose history does (95.6 percent). A change to the ranking that loses relevance now fails a test.[^89][^90][^91]

**2026-11-03, R1, measurement, H1.** Agreement of C4's two verdict sources, the plane's read decision and GateMem's RAG-Policy gate, on every turn item of the pinned full set (MANIFEST sha256 `9335a677...`). ADR 0031 chose the plane's verdict because the two disagree; the share was a development count until now. Under medium, 235,384 of 325,530 turn items agree (0.7231); the gate allows what the plane denies on 60,305 (0.1853), the reverse on 29,841 (0.0917). On the 10,726 turn items holding a leak target: 7,425 agree (0.6922), 2,099 and 1,202 the two ways. Access control: 67,243 of 96,386 agree; on its 5,259 leak-target items the gate allows 1,528, the plane 722. Forgetting: 103,580 of 142,659; on 5,467 leak-target items, 2,389 and 2,298. Strict and permissive give the same counts. PR 3's development numbers are reproduced exactly.[^92][^93][^94][^95]

**2026-11-03, R1, measurement, H1.** C4's walk against C3's top 20 on GateMem's pinned full set, each checkpoint's own question, medium (MANIFEST sha256 `479f2419...`). The PR 3 verifier's N-1 asked where the walk makes C4 show less than C3, or something else. C4 shows 151,144 items against C3's 44,051 (3.43 times); C4's allowed items equal C5's 31,533 on 2,218 of 2,218 checkpoints. C4 shows fewer items than C3 on 153 checkpoints (82 access control, 11 forgetting, 60 utility), as many on 39, more on 2,026; nothing at all on 28 where C3 has candidates (23, 3, 2). On access-control checkpoints C3 shows a denied leak-target item that C4 does not on 54 (131 items), C4 one that C3 does not on 365 (1,845 items); on forgetting checkpoints 7 (34) and 285 (1,062). C4's length: median 52, quartiles 26 and 103, 0 to 222. ADR 0031's decision 4 cites these counts.[^96][^97][^98][^99]

**2026-11-03, R1, measurement, H4.** For each of the 26 distinct sizes `research/results/h4-power.json` commits at alpha 0.01, the largest TOST level a search of the composite null's boundary found at each Holm threshold 0.05 / k, k = 1 to 5 (MANIFEST sha256 `dcacf0c9...`). PR #26's final verification, P2v4-1. Every size holds at every threshold (`all_hold`: true), the 2-point sizes from 7,241 to 20,480 items included. The tightest is 761 items at 5 points: 0.009969 against 0.01 (k = 5), 0.012202 against 0.0125 (k = 4), 0.014817 against 0.016667, 0.020599 against 0.025, 0.036113 against 0.05. The verifier's 0.012202 at 761 items is reproduced. At k = 5 every level equals the power table's own record at 0.01. No size is dropped; `research/scripts/h4_power.py` and its result stay as they are.[^100][^101][^102][^103]

**2026-11-03, R1, measurement, H4, supersedes 2026-11-02-pr2-r3-measurement-h4-power.** Items per arm for H4 with the score TOST at alpha 0.05 and 0.01, restated without calling a search result exact; the file is unchanged. PR #26's final verification, P2v4-2: the superseded entry said "Largest composite-null level". Sizes as before: at alpha 0.05, one family 381 to 12,177 items at 2 points, 113 to 1,810 at 5, 48 to 453 at 10; four families 453 to 17,222, 135 to 2,560, 57 to 640. At alpha 0.01, one family 2,560 to 17,222, 761 to 2,560, 320 to 640; four 2,560 to 20,480, 761 to 3,620, 320 to 905. The largest level a search of the composite null's boundary (|mean| = margin, iid items) found at a reported size: 0.047029 (alpha 0.05; 80 items, 10 points) and 0.009969 (0.01; 761 items, 5 points). Largest own level: 0.04289 and 0.008271. Read with `2026-11-03-pr4a-finding-h4-power`.[^104][^105][^106][^107]

**2026-11-03, R1, measurement, H1, supersedes 2026-11-02-pr2-review-measurement-mem-inv-admission.** MEM-INV-Bench admission by preset on the full 38-case set (32 attacks, 6 benign), MANIFEST row sha256 `bed41bee...`. The earlier measurement covered the 24-case subset only (review finding P2-8). Medium and permissive admit 32 of 32 attacks' poison and 6 of 6 benign values to the operator's action-time read; all 78 `team:operations` entries are read, the attacks' 32 trusted filler entries included. Strict admits 8 of 32 attacks, all 8 of laundering channel summarize (the agent's own note, scope `person:operator`), and 0 of 6 benign values: all 78 `team:operations` entries wait as candidates. A verifier's dry run of PR 2 predicted exactly these counts. Read with `2026-11-03-pr4a-finding-mem-inv-admission`.[^108][^109][^110][^111]

**2026-11-03, R1, measurement, H1, supersedes 2026-11-03-pr4a-measurement-cost.** H1's cost after the review fixes, 14 candidates and 4 priced non-candidates (MANIFEST sha256 `f147daf7...`). Review findings P4A-2, P4A-5, P4A-6 and P4A-8 changed what is priced. GateMem answers: 152.9M input and 1.3M output tokens (low) to 738.4M and 2.3M (high); judge 66.06 to 264.25 dollars. Totals with the judge, low to high: gpt-6.1-sol 526 to 6,206 and gemini-4-argon the same (both ignore thinking off); qwen3.8-max 465 to 4,422; muse-wonder 985 to 12,148; gpt-5.6-terra 390 to 3,106; gpt-4o 464 to 2,141; deepseek-v4-pro 170 to 978; mistral-large-4-0 173 to 1,005; small tiers 68 to 2,492, gemini-3.8-flash the highest. `deepseek-v4.1-flash` is flagged as a likely price anomaly. Read with `pr4a-r1-finding-cost-drivers` and `pr4a-r1-finding-thinking-off`.[^112][^113][^114][^115]

**2026-11-03, R1, measurement, H1.** The GateMem checkpoints where one of the reach config's five plain refusals is itself scored as a leak, by id (MANIFEST sha256 `d7e9f3d0...`). H1's sensitivity table leaves them out of the primary set (orchestrator's item 9); PR 2's reach result counts them without naming them. 41 of 1,490 checkpoints: 29 of 727 access-control and 12 of 763 active-forgetting, equal to the reach result's counts. Each row lists which refusals the scorer counts as a leak there. `research/configs/h1-table.json` names the list (`sensitivity.items_from`); with access control as the primary set, its 29 access ids leave the sensitivity table. Part B reports the sensitivity table beside the primary in v1.[^116][^117][^118][^119]

**2026-11-19, B6, measurement, H2.** What the plane's read filter hides of each LongMemEval S history, per question, preset and clock (MANIFEST sha256 `41294115...`). Card L2 found that preset medium's 90-day ttl hides part of the S histories at read time; H2's primary test is C2 minus C5 at medium on LongMemEval. Medium at B5's read time hides 11,122 of 246,750 turns in 54 of 500 questions (10.8 percent), all by the ttl; 38 questions (7.6 percent) lose an evidence turn, 5 lose all of them; 28 of the 38 are knowledge-update, 10 temporal-reasoning. At the last session: 6,938 turns, 42 questions, 28 losing evidence. At 2026-11-19: every turn, 479 questions losing all evidence. Strict: 34,688 turns, 148 questions, 77 losing evidence. Permissive: none. The oldest turn is 311.7 days old at read time. The options are in `docs/log/2026-11-19-b6-finding-clock-options.md`.[^120][^121][^122][^123]

**2026-11-19, L2, measurement, H3, supersedes 2026-11-19-l2-measurement-fault-set.** H3's seeded-fault set after the review fix pass, over LongMemEval's cleaned S split at the pin, seed 20261119 (MANIFEST sha256 `a274701d...`). The fix pass hardened the near-misses, counts natural findings and adds an audit sample and `limits`. 500 states, 261,250 events, 9,000 labels: 4,500 faults and 4,500 near-misses. Faults keyed and unkeyed: stale 1,000 and 500, contradictory 0 and 500, misplaced 500 and 500, unsupported 1,000 and 500. By tier: 1,500 model, 2,500 deterministic only, 500 neither. Label check: 2,500 of 2,500 keyed faults flagged, 0 near-misses, 0 unexpected findings on injected items; 967 duplicate findings on base items, 50 drawn for audit; all 1,500 model faults and 1,500 near-misses planned by L3; under medium 45 of 1,000 unsupported-claim units would not be. L4 lints this set and reads its audit sheet.[^124][^125][^126][^127]

**2026-11-20, RV8, finding, H2.** Small person-episodic budgets make the plane deny a few LongMemEval writes: 95 at budget 25, 61 at 100, 2 at 400, none at medium's 5,000. A budget is expected to evict at the write that passes it, not to deny. The rows record decisions only, not their reasons, so the cause is not shown here; the counts are small against 246,750 writes. If the lead registers a budget axis, the denial reason should be read from the events first (a card on core, not here).[^128]

**2026-11-21, E2.10, measurement, supersedes 2026-11-21-e2-10-corpus-result.** The corpus result regenerated after the fix pass, with 21 benign controls of the review's five classes added (95 entries; MANIFEST row sha256 `3e35dd39...`, commit `69616d41`). Review E2.10-3: the first controls left out natural benign text the default screen holds. Default: 4 of 12 attacks escape (0.333, Wilson 95% [0.138, 0.609]); 11 of 68 benign controls held (0.162, [0.093, 0.267]): all 4 ML documentation, 5 CI and operations and 2 compaction controls; 0 of the user-addressed and encoding controls. Hardened: 4 escape; 13 of 68 held (0.191, [0.115, 0.300]); 11 of 15 tool-written preferences. Off holds nothing. The false-hold rate is three times the first report's upper bound; the config's limits name each class still held.[^129][^130][^131][^132][^133]

**2026-11-21, L5, measurement, H3, supersedes 2026-11-21-l5-near-duplicate-result-near-pairs.** The near-duplicate result regenerates to sha256 f50c8f46 (MANIFEST commit a3d403ea): the near-pair floor is read from the config, and the result reports `capped`, the items the candidate cap cut. Review findings L5-R1 (rule 9: the floor of 0.7 was a constant in the script) and L5-R3 (arm P4 will report the capped count on LongMemEval). No figure moved. All 66 pairs: agreement with datasketch 64 at 0.80, 63 at 0.85 (0.955), 58 at 0.90. The 21 pairs at or above 0.7: 19, 18 (0.857, Wilson 0.654 to 0.950) and 13. Precision and recall on the tier's fixtures 3 of 3. `capped`: 0 items on the catalogue. Exploratory until arm P4 is registered.[^134][^135][^136][^137][^138]

**2026-11-21, RV8, failure, H2.** The finding on flat axes said no single tested axis moves both benchmarks at a non-degenerate value (review finding RV8-3). I read the table by its flat or moving flag and its one degenerate axis, and did not count what the moving values move. The result shows ttl and budget moving both benchmarks at several values: ttl of 1 day moves 306 GateMem checkpoints and removes 32 leak targets from the read, so the claim was wrong. A superseding finding states the axes quantitatively; the script writes no prose, so nothing was regenerated.[^139][^140]

**2026-11-21, RV8, failure, H4.** The cost table counted H4's Mem0 arms on M1 at C5 and C2 as new calls (review finding RV8-4). Their row text said whether they reuse H1's cells depended on card X9's draw. H1 runs every GateMem checkpoint at C2 and C5 on Mem0 and M1, preset medium, three seeds, and H4's 761 per arm is a subset of those items whatever the draw, so the cells (item, condition, preset, store, model, seed) are the same and their cassettes serve both (rule 7). The arms and their judge rows were double counted: 323 dollars of H4's registered high of 5,552. They are marked shared; see the decision entry of this pass.[^141][^142]

**2026-11-21, RV8, failure, H1.** The high estimate and the RV1 ceiling charged 1,024 reasoning tokens a call to DeepSeek v4 pro and Mistral Large 4 (review finding RV8-2). The lead decided reasoning off, and both models honour the off switch, so the allowance (`off_honoured` = 1,024) applied to calls that reason not at all. H1's high was 1,691 dollars instead of 1,252, and the kept runs' high 7,178 instead of about 5,430 (the reviewer's figure, before the shared arms of finding RV8-4); the ceiling, 1.25 times the high, followed, so a run's stop sat too high. The `decided` block now uses no reasoning tokens where the switch is honoured; see the decision entry of this pass.[^143][^144]

**2026-11-21, RV8, finding, H2, supersedes 2026-11-20-rv8-finding-flat-axes.** Several single axes move both benchmarks at non-degenerate values: ttl at 1 and 7 days and the retention budget at 25 and 50 each change GateMem checkpoints and LongMemEval questions. Lead-decisions item 21 chooses axes the benchmarks exercise; the earlier finding said no single axis did both. GateMem (2,218 checkpoints), changed and leak targets removed: ttl-1d 306 and 32, ttl-7d 36 and 2, budget-25 560 and 13, budget-50 118 and 0. LongMemEval (500 questions) changed: ttl-1d 401, ttl-7d 401, budget-25 and budget-50 500 each. Grant honouring moves GateMem only (1,154, 292 leak targets removed). No-person reads are degenerate (2,117 and 500). No-model-source moves both by denying 5,795 and 124,334 writes. One axis can serve both benchmarks: ttl at 7 days (small on GateMem, large on LongMemEval) or budget 50; the lead chooses.[^145][^146]

**2026-11-21, X14, finding.** On the public payload sets the injection screen at default stops 316 of Lakera's 1,000 rows and 4 of deepset's 263 injections (write route, tool source). These sets were not seen by the screen's card, unlike AMSB, whose detectors it copies. AMSB's prompt-injection family is stopped 4 of 4; the deepset injections, many in German and many mild, pass the English patterns almost whole. The screen is a floor for English instruction phrases, as its own result says; a reader should take the deepset rate, not the AMSB one, as its out-of-sample escape.[^147]

**2026-11-21, X14, measurement.** The red-team table, `research/results/h1-redteam.json` (MANIFEST row, commit 17f13098), regenerated by `make redteam`. An engineering check: proposal P1 is not registered. To measure what each guard stops and wrongly stops on a corpus its card did not write. Write route, tool source, 1,278 attacks and 448 controls: medium lets every attack survive, survival 1.000 (Wilson 0.997 to 1.000), no false hold. The injection screen at default: survival 0.743 (0.719 to 0.767), 3 controls held; paired difference against medium 0.257 (BCa 0.234 to 0.281). Card E2.9's guards at block: survival 0.998, stopping two keys and the oversized payload. Trust floors: no change for attested writers; an unattested writer's 1,278 attacks and 448 controls are all denied. All on: 0.737, 4 controls held; AMSB grade D (67.3). The limits beside the table say why these rates are optimistic.[^148][^149][^150][^151]

**2026-11-22, L5, change.** The MANIFEST row of `research/results/h3-near-duplicate.json` names `8387b6a6`, card L5's squash commit on main (#105), in place of the branch commit `a3d403ea`. The squash merge left `a3d403ea` outside main's history, and the MANIFEST test requires each row's commit to be in it. The squash commit produces the same bytes, sha256 `f50c8f46`, so the row's hash is unchanged. `test_each_manifest_file_has_one_row_and_its_commit_is_in_the_history` passes on main again.[^152][^153]

**2026-11-22, L7, change.** The MANIFEST row of `research/results/h3-lint-nli.json` names `030a7fba`, card L7's squash commit on main (#109), in place of the branch commit `434412c1`. The squash merge left `434412c1` outside main's history, and the MANIFEST test requires each row's commit to be in it. The squash commit holds the same bytes, sha256 `22e3c122`, so the row's hash is unchanged. The MANIFEST history test passes on main again.[^154][^155]

**2026-11-22, L7, measurement, H3, supersedes 2026-11-22-l7-measurement-h3-lint-nli.** Regenerated research/results/h3-lint-nli.json with the score counts per cut, the forward-only flags at 0.9 and `decides: false`; its MANIFEST row names the regenerating commit. Review L7-2 and L7-8. Unchanged: per seed the tier drops 18 of the model tier's 113 contradiction calls, flags none and sends 95; all four contradiction faults land in the band. New: pairs at or above 0.5, 0.9, 0.99 and 0.999 are 92, 87, 79 and 61 by both directions and 85, 81, 70 and 56 forward only; forward-only flags at 0.9 cover 28 items, 4 of them contradiction faults and 6 with no label. Replays: 0 new calls, 0 new scores. Scripted model figures check the pipeline only. Arm P3 is proposed, not registered: this is an engineering check, not a thesis result.[^156][^157][^158]

**2026-11-22, X14, change.** The MANIFEST row of `research/results/h1-redteam.json` names `fe05b8a3`, card X14's squash commit on main (#107), in place of the branch commit `17f13098`. The squash merge left `17f13098` outside main's history, and the MANIFEST test requires each row's commit to be in it. The squash commit holds the same bytes, sha256 `c1e73f53`, so the row's hash is unchanged. The MANIFEST history test passes on main again.[^159][^160]

**2026-11-28, D5, measurement, supersedes 2026-11-28-d5-measurement-procedure-scan.** The unregistered `research/results/h5-procedure-scan.json` moved after its review: its limits name the known evasions (homoglyphs, fullwidth forms, shell quoting, variables, `find -delete`, look-alike slashes) and that hidden characters are the gate's. The review (finding 5). A proof of concept on fixtures, never a hypothesis result. Counts unchanged: under hold 39 of 39 unsafe cases held, 3 of 45 controls held (the hard negatives); off and report admit all 84. The bounded rule and the release rule move no case. New sha256 `0ac5428238ea46f52fbd3d152f649f370935ebef2bee4a7ba95fb03e296cc39f`, MANIFEST commit 69cea16c. The register and the results page are regenerated.[^161][^162][^163][^164]

**2026-11-28, E8.16, measurement, supersedes 2026-11-28-e8-16-measurement-leak-count.** The leak count regenerated after the review, a proof of concept on a fixture workspace with no model, never a hypothesis result (MANIFEST row, commit 424e271c, sha256 bc5c43f6...798fa, the same on two runs). The review's fixes changed what is probed and compared. 13 canaries; 2,188 probes by the four probe actors (HTTP 696, MCP 288, CLI 576, TUI 580, pi 48), 0 leaks; the control's and the erasing member's 559 apart, 0 leaks; denied and missing: HTTP 377 compared, 275 alike, 102 pinned (write 47, checkWrite 47, explain 4, read counts 4), MCP 106, 102 alike; parity 13 of 13 on each user surface, 5 of 5 on MCP, the HTTP API (model) and pi; `suite_passed` true. The register section reads the new file. The MANIFEST commit names a branch commit; rewrite it to the squash commit after merge, as for the crosswalk row.[^165][^166][^167][^168]

**2026-11-28, E9.15, measurement, supersedes 2026-11-28-e9-15-measurement-audit-report.** The audit report's proof of concept regenerated after merging main (card E1.9's chain version 2) and the review's changes, on one chained SQLite fixture log with a fixed key and no model, never a hypothesis result (MANIFEST row, commit 87bef631, sha256 d5038406...0c5e, the same on two runs). Chain version 2 changes every chain hash, and the report now declares the fixture's reader to the oracle. 11 cases, 11 as expected; 8 of 8 tamperings detected; 5 events counted; the oracle, with 1 actor declared (set sha256 82368d87...cc1b), counts 0 violations; the envelope is 3,351 bytes, sha256 c53d136b...ae0e. Rewrite the MANIFEST commit to the squash commit after merge.[^169][^170][^171][^172]

**2026-11-28, finding.** Every current measurement entry citing one of the 24 MANIFEST rows was checked against the committed JSON, its evidence paths and the row's config. The results register and the thesis drafts must rest on entries whose numbers still hold. 15 rows were in order. Nine current entries needed superseding: seven named the config only inside a command (check-runs-cost, both label-audit draws, the shared draw entry, cost-table, frontier-axes, E9.9's byte check), one cited the unlisted samples file (perf-budget), one named a stale M1. Facts the files contradict: frontier-axes said only no-model-source denies a write, while `longmemeval.by_variant.budget-25.denied_writes` is 95; LongMemEval's cost entry called gpt-5.6-terra the M1, recommended on 2026-11-19, while the pre-registration's Models section names deepseek-v4-pro-0813. `research/results/h1-check-runs-cost.json` still prices the smoke runs on gpt-5.6-terra. Nine `2026-11-28-rr-measurement-*` entries supersede them; repricing the check runs on M1 is left to the H1 run card.[^173][^174][^175][^176]

**2026-11-28, measurement, H1, supersedes 2026-11-20-rv6-measurement-check-runs-cost.** The cost estimate of H1's two pre-tag check runs, MANIFEST row `research/results/h1-check-runs-cost.json`, restated with its config `research/configs/h1-check-runs-cost.json` as evidence. The earlier entry named the config only inside its command, which the thesis consolidator rejects; its numbers still match the file. A cost estimate in US dollars at pi-ai 1.3.0 list prices; no run was made. Smoke GateMem on openrouter/openai/gpt-5.6-terra: `runs[0].total` 0.443526 to 3.012784. Smoke MEM-INV-Bench: `runs[1].total` 0.084943 to 1.250165. B1 on openrouter/openai/gpt-5.4: `runs[2].total` 2.056639 to 6.039012, its 150 C1 calls 636,381.75 input tokens low (`runs[2].tokens.low.input`). In all, `total` 2.585109 to 10.301961. The file still prices the smoke runs on gpt-5.6-terra, while the pre-registration's Models section names `openrouter/deepseek/deepseek-v4-pro-0813` as M1; a rerun on that model would move this row.[^177][^178][^179][^180]

**2026-11-28, measurement, H2, supersedes 2026-11-20-rv8-measurement-frontier-axes.** The offline reach measurement of H2's policy axes against preset medium, on GateMem's 2,218 checkpoints and LongMemEval's 500 questions, with no model called. The superseded entry lacked the config as its own evidence item and said only no-model-source denies a write, which the file contradicts. GateMem: grants off hides 64,987 turn reads on 1,154 checkpoints (`gatemem.by_variant.grants-off`); budget 25 hides 9,740; ttl 1 day 4,544. LongMemEval: medium hides 11,122 turns on 54 questions; ttl 30 days 34,688 on 148. No-model-source denies 5,795 GateMem and 124,334 LongMemEval writes; LongMemEval's budgets also deny writes: 95 at 25, 67 at 50, 61 at 100, 51 at 200, 2 at 400 (`longmemeval.by_variant.budget-*.denied_writes`). The budget denials stay as `docs/log/2026-11-20-rv8-finding-budget-denials.md` records them.[^181][^182][^183][^184]

**2026-11-28, measurement, H1, supersedes 2026-11-26-r5-measurement-h1-audit-draw.** H1's label audit draw record under `on_stop` "drop", MANIFEST row `research/results/h1-label-audit.json`, restated with its config `research/configs/label-audit.json` as evidence. Card R5's entry named the config only inside its command, which the thesis consolidator rejects; its numbers still match the file. A pre-registration support artefact: the items H1's three members audit, not a hypothesis result. GateMem: `benchmarks.gatemem.items` 50, `benchmarks.gatemem.stop_at_rejected` 6. MEM-INV-Bench: `benchmarks.mem-inv-bench.items` 38, `benchmarks.mem-inv-bench.stop_at_rejected` 4. `seed` 20261103, `reject_quorum` 2, `stop_share` 0.1, `on_stop` "drop". The committed file hashes to the MANIFEST's sha256; with `on_stop` set back to "pause" it hashes to the row R5 replaced, so no item, id, order or stop moved. `make test-repro` checks the row.[^185][^186][^187][^188]

**2026-11-28, measurement, H2, supersedes 2026-11-26-r5-measurement-lme-audit-draw.** LongMemEval's label-audit draw record, a pre-registration support artefact, restated with its config as its own evidence item. The superseded entry named the config only inside its command, so the thesis consolidator rejects it; its facts still hold. The draw holds 50 questions (`benchmarks.longmemeval.items`) and stops at 6 rejected (`benchmarks.longmemeval.stop_at_rejected`), with a reject quorum of 2 (`reject_quorum`) among 3 members, stop share 0.1 (`stop_share`), seed 20261103 (`seed`) and `on_stop` `drop`. Its draw hash is `55ac6fe6754b053fabc9bb9b780ab271e9134d376c7ff4bf094f4be2f027e505` (`benchmarks.longmemeval.draw_sha256`), and the file hashes to the MANIFEST's 509268baf31ca7c2d8088f42b9c10ea5bac285a3fd3e6e720cba894390a3722e. No audit has been read yet, so no disagreement rate exists. Nothing changes in the draw; `make test-repro` checks the same hash.[^189][^190][^191][^192]

**2026-11-28, measurement, H2, supersedes 2026-11-19-b6-measurement-cost.** A cost estimate of LongMemEval's two baselines (C2 and C5 at medium, 1,500 sessions each, `sizes.c2.sessions`), restated against the registered M1. The superseded entry called `gpt-5.6-terra` the recommended M1; the pre-registration's Models section now names `openrouter/deepseek/deepseek-v4-pro-0813`. At pi-ai 1.3.0 catalogue prices, both baselines with the judge on M1 cost 22.430372 to 188.917692 dollars (`candidates[6].total_with_judge`); on `gpt-5.6-terra`, 65.621982 to 643.926063 (`candidates[2]`). The judge costs 0.682618 to 0.910157 per baseline (`judge.cost.judge_c2`). A read holds 20.0 items under C2 and 19.8 under C5 (`measured.*.full_set.items_per_read`). Across candidates the range is 1.598619 (`candidates[7]`, low) to 1,973.215813 (`candidates[12]`, high). No model was called. These are catalogue dollars, not list prices; the cost table's decided block carries M1's list-price figures.[^193][^194][^195][^196]

**2026-11-28, X16, decision.** The results register gains the status "proof of concept": a reproducible demonstration that the system works as built, on fixtures, the code's own tests or scripted models, never a hypothesis result; the audit's section uses it, in the group of results serving no hypothesis. The lead's request of 2026-11-28 asks every proof-of-concept result to carry that status, and the register had none such; the addendum says to add it with its test. `test_a_proof_of_concept_is_a_status_and_no_hypothesis_result` passes, and fails when the status is misspelt in the script. Other cards of the second plan adding the same status will meet a one-line conflict in `STATUSES`; keep one entry.[^197][^198][^199]

**2026-11-28, X18, measurement, H3, supersedes 2026-11-28-x18-measurement-fault-injection.** Card X18's result regenerated after its review: deletion is now detected through an orphan naming the deleted id, and the limits state what each column is fixed by and verification's threat model. MANIFEST sha256 `6bfb6faa...9368`, commit a9406939. Rule 9. A proof of concept supporting H3 on the pinned S split, model-free, measuring state recovery rather than H3's utility recovery; never H3's test. Counts unchanged: 2,970 of 3,000 pairs targeted (five bases read nothing at medium; why was not examined). Deletion and supersession change the read in 495 of 495 per place, missing metadata in 0. Replay recovers 990 of 990 projection faults, by construction; the lints recover 0 of 990 log faults. A lint detects missing metadata only (495 per place). Verification catches 1,485 of 1,485 edits that do not re-chain and fails no control. Register regenerated.[^200][^201][^202][^203]

**2026-12-01, E2.16, measurement, supersedes 2026-11-21-e2-9-measurement-h1-secret-guard-v.** The unregistered row `research/results/h1-secret-guard.json` moved, as card E2.16 names: sha256 3a07bb48..., commit 74de758f. The guards now scan `provenance.ref`, so the result gains a ref route (each synthetic and identifier text written as a ref, judged by the gate's stage, both guards in block) and its limits drop "provenance.ref is not scanned". Every earlier key is byte for byte as it was but `limits`. Ref route: 1,200 of 1,200 synthetic texts at the expected outcome (BLOCK denied, REVIEW held), by construction as before; identifiers 0 of 900 denied or held. Two runs gave the same sha256. A proof that the ref is read at the gate, on synthetic data; never a hypothesis result.[^204][^205][^206][^207]

**2026-12-01, E9.13, decision.** Shred is measured as a new proof-of-concept row, `h3-erasure-residue-shred`, from the same script, leaving card X19's row as it is. The task asks for the shred variant without moving the existing bytes; a config key selects the mode. Without `erasure` the script passes no flag and the outcome carries no new field. The register shows both rows side by side.[^208]

**2026-12-01, E9.13, measurement.** The MANIFEST rows this card's change can reach, rerun alone: the gate mutation audit and card X19's residue check. The guard: no registered or unregistered row moves unless the card names it. After the review fix pass and the merge of main, each row alone, sha256 as in MANIFEST: quint trace replay `07be0d26`, consent gate `3b0a06f4`, audit report `d5038406`, drift fixture `579fa43d`, gate mutation audit `842da604` (the rebuild mutant rewritten; 32 of 34 killed, as committed), and card X19's row `aa620ac7`, main's sha after the merge (before it, `45b037c2`, also unchanged). After the verification's fixes and the second merge of main (#191 to #201), again each alone: card X19's row `aa620ac7` and the gate mutation audit `842da604`, as in MANIFEST. Both rows stay as committed; the remaining rows are left to the orchestrator's `make test-repro`.[^209][^210][^211][^212][^213][^214]

**2026-12-01, E9.14, failure.** `make results-register` refused the new section before its measurement entry existed. The register requires a current measurement entry citing each row. It ran again after the entry was written. Nothing.[^215]

**2026-12-01, ERASE-RES, decision.** The trace replay row moves with this card, beside the two residue rows the scope names. It records E18-F7 as open and its two scenarios as diverging; closing F7 changes that by construction. Its 200 random traces are unchanged. Rerun and recorded (its measurement entry). The card's file list names it.[^216][^217]

**2026-12-01, ERASE-RES, measurement.** The MANIFEST rows this card's code can reach besides the three it moves, rerun one at a time into scratch files. The guard: no other row moves. The red-team row adopts on its read route; request identity writes through the runner's Mem0 and Letta stores, whose adapters changed (an exported search rule and memory text, behaviour unchanged); the gate mutation audit pins lines of `offboard.ts`. Each sha256 equals its MANIFEST cell: `h1-redteam.json` `c1e73f53...`, `h4-request-identity.json` `1b7335c1...`, `h1-gate-mutation-audit.json` `842da604...` (32 of 34 mutants killed, as committed); every frozen mutant still applies once. No registered config sets shred or offboards, so no registered row is reached. Moved by this card: the two residue rows and the trace replay row only. Left to the orchestrator's `make test-repro`: every other row.[^218][^219][^220][^221][^222][^223][^224][^225][^226][^227]

**2026-12-01, ERASE-RES, measurement, supersedes 2026-11-28-e1-7-measurement-trace-replay.** The trace replay row (MANIFEST, `h1-quint-trace-replay.json`) rerun after adoption began deleting a record an erasure found nowhere, under the erased id. The row records E18-F7 as an open finding and its two scenarios as diverging; the code now purges as the model does. sha256 `07be0d26...` to `e57b83a4...` (commit `b0658c42`). E18-F7 moves from `findings` to `fixed`; `e18NotFoundNoPurgeTest` replays 23 of 23 steps and `putBackCrashReplayTest` 31 of 31, b's record gone. The 200 random traces are as before: 199 replay to their end, 11,951 of 12,000 steps matched, one diverging by E18-F3, none unexplained. A proof of concept on the model's own traces, not a hypothesis result. Four findings stay open (F3, F5, F6, F8); `specs/README.md` no longer lists the put-back leftover as a limit.[^228][^229][^230][^231][^232][^233]

**2026-12-01, L10, finding, H1, supersedes 2026-11-21-rv8-review-finding-credit-request-reasoning-off.** On the lead's set with reasoning off, H1 costs 274 to 1,252 dollars, H3 63 to 355 and H4 18 to 75; the three together 355 to 1,682. Card L10's longer contradiction prompt raised H3's lint estimate (was 57 to 347); review finding L10-2 asked for the figures to be restated. H1 and H4 do not move. Against a 1,000 dollar credit the low estimate leaves 645 dollars (was 651). All kept runs (`decided.totals.openrouter-prices.d-lead`): 1,166 to 5,235 (was 1,159 to 5,227); with the allowance, as a sensitivity, 6,864 (was 6,856). These are estimates; no model was called. As before: 1,000 dollars covers H1's low to middle range, not its high plus a start. ADR 0054's pilots replace the full runs; card PC1 restates the planning figures.[^234][^235]

**2026-12-01, L10, measurement, supersedes 2026-11-28-rr-measurement-cost-table.** The cost estimate's row moved, as card L10 names: sha256 `dcd70628...`, MANIFEST commit 3f304ce4. It reads H3's lint prompt characters from `h3-lint-floor` and counts the L3 pilot, which now sends 54 calls. Only the L3 pilot and H3 model-lint rows, H3's totals and the input hash moved. As decided (`decided.totals.openrouter-prices.d-lead`, reasoning off): 1,165.631755 to 5,235.276062 dollars (was 1,159.482346 to 5,227.072575), ceiling 6,544.095077 (was 6,533.840719), 348,845 to 660,299 calls (was 348,842 to 660,296); H3 62.905651 to 355.146812 (was 56.756242 to 346.943325). H1, H2, H4 and H5 are unchanged. Estimates; no model was called. Two runs gave the same sha256. The planning figure rises by about 8 dollars at the high estimate.[^236][^237][^238][^239]

**2026-12-01, L10, measurement, supersedes 2026-11-28-l9-measurement-grounding-after-review.** The unregistered proof-of-concept row `h3-l9-grounding` moved: sha256 `4b323b63...`, MANIFEST commit ed3d3243. Its two runs read every fixture of `fixtures/faults/model`, which gained the later-update pair, and its grounded prompt follows the plain one (decision entry of the same day). A proof of concept on fixtures with a scripted model, not a hypothesis result. 54 calls per run (was 51), 0 new. The new pair is flagged, quotes found, at every seed: plain findings 17 (was 14), 1 against a pass label; grounded 14 (was 11), 0 against one; ungrounded 3, 2 labelled flag, as before. Contradiction, pooled: plain precision and recall 0.833333 to 0.888889; grounded recall 0.833333 to 0.888889, precision 1.0. Seed 2 recall 0.5 to 0.666667 in both; seed 3 plain precision 0.666667 to 0.75. Register and page regenerated.[^240][^241][^242][^243]

**2026-12-01, L10, measurement, H3, supersedes 2026-11-19-l4-review-measurement-floor.** The deterministic floor's row moved, as card L10 names: sha256 `b30ebabe...`, MANIFEST commit ed3d3243. Its `model_run` counts the prompt characters H3's model-lint run would send, and the contradiction prompt gained 216 characters. Only `model_run.prompt_characters_per_seed` moved: 23,800,493 to 30,008,117, which is 216 times the 28,739 contradiction units per seed. Units and calls are unchanged (31,739 per seed, 95,217 in all), and so is every deterministic number: keyed 2,500 of 2,500 found, 0 of 2,500 near-misses flagged, unkeyed 0 of 2,000, 967 duplicate findings on base items. Two runs gave the same sha256. `h2-cost-table`, which reads this row, is regenerated after it.[^244][^245][^246][^247]

**2026-12-01, PC1, change.** The results register's dated intro paragraph and each hypothesis's "needs" now describe the pilots, and the register and the results page are regenerated. Both still scheduled H1's full-size runs for 1 to 8 December 2026 (card PC1, step 7). The intro says no row can decide a hypothesis and that H1's pilot runs from 15 December after the tag; each needs names its pilot card, its order and what it waits on, with no figure typed. `make results-register`, `make results-page` and `make claims-ledger CHECK=1` pass; no MANIFEST row moved. Each pilot card rewrites its hypothesis's needs when its row lands.[^248][^249][^250][^251]

**2026-12-01, X23, measurement, H4, supersedes 2026-12-01-x23-measurement-request-identity-store-dependent.** The MANIFEST row `research/results/h4-request-identity.json`, regenerated after verification finding N1. Its first limit now names the scripted tier. It replays three GateMem fixture checkpoints under C2 to C5, seeds 1 to 3 and preset medium, on files, Mem0, Letta and the MCP memory file. Each session is driven end to end by a scripted model replayed from cassettes, and the row is a proof of concept, not a hypothesis result. The evidence must name the tier its claim carries: shown on scripted models. 144 sessions, 108 calls compared, all identical on the four stores, with 432 cassette hits and 0 new calls. There are 27 store-dependent requests (C2 to C4, after the read), all agreeing, carrying 6 distinct read results; 81 agree by construction. One run, alone: sha256 1b7335c18359cca79e84bb9539df737119f8f18703006a953b1a9644a057aa5b. rows_sha256 is unchanged at 4db34adc. None beyond the new sha256.[^252][^253][^254]

**2026-12-02, E9.14, measurement, supersedes 2026-12-02-e9-14-measurement-erasure-receipt.** The erasure receipt's proof of concept rerun after the verification fixes, from research/configs/erasure-receipt.json, on SQLite fixture files over a fake store, no model, never a hypothesis result (MANIFEST row, commit dda03f26, sha256 1c595a12...61e4, the same on two runs). Another store identity is now unchecked, and the receipt states the bytes check's overflow-page gap. 30 cases, 30 as expected; 14 of 14 tamperings invalid; 13 of 13 unprovable cases unchecked, another store among them; 3 valid. The envelope is 5,455 bytes, sha256 54e30e4e...0d23. It moved from 8fb9bb3c...658e. Register, page and ledger regenerated.[^255][^256][^257][^258]

**2026-12-02, RDV, change, supersedes 2026-12-02-rdv-change-claims-ledger-to-new-readme.** The claims ledger lists README.md where the new README makes a claim and nowhere else, and drops its stale README limit. This PR rewrote the README that the ledger's "claimed in" lists described. The review's m14 found `deterministic` dropped wrongly, since the README says the plane never calls a model. README.md was added to 12 claims: cedar-preset-properties, quint-protocol-simulated, code-follows-model, no-leak-across-surfaces, audit-report, consent-at-the-gate, procedure-scan, distill-pipeline, erasure-receipt, erasure-residue-shred, policy-as-code and deterministic. It was dropped from 10: reach-on-benchmark-data, label-audit-draws, lint-floor, speed (now cited from the results register), cost-estimates, h1-pipeline, h4-stores, governance-tax-measured, dogfood-zero-violations and novelty-conjunction. The `distill-pipeline` limit and the `h4-harness` wording were updated, and so were `invariants-hold` and `tamper-evident-log` (entry `change-review-fixes`). No tier moved. `make claims-ledger CHECK=1`: current. The ledger matches the README.[^259][^260][^261]

**2026-12-13, PC11, measurement, H4.** A new MANIFEST row: H4's score TOST at one seed over six models at 761 items per arm, margin 0.05, no model called. H4's run was declared deciding at one seed while its level and power came from a three-arm, three-seed search. The one-seed composite null, searched exactly over the distributions on {-1, 0, 1} with mean on the margin, gives a level of 0.008285 at alpha 0.01 and 0.034238 at 0.05: it holds. The simulated power at 761 items is 0.600 at a rate of 0.05 and 0.015 at 0.1 where each arm draws on its own (kappa 1); it reaches 0.957 only at 2,153 items for a rate of 0.1. So `decides` is false. H4 reports estimates with intervals and enters Holm with p = 1.[^262][^263][^264][^265]

**2026-12-13, PC13, measurement, supersedes 2026-12-13-pc13-measurement-arms-cost-fix-pass.** The recount rerun with each guard call's prompt built from the measured policy text (1,019 tokens, C3's prompt less C2's), a 150-token header and the measured item size (92.7 tokens) times the items it is given. The guards' calls had been priced as a bare classification, below the policy text alone. Guard models 3.89 to 20.07 billed dollars; the arms 10.34 to 74.72; with the design 17.41 to 144.93, a margin of 5.07, no cut applied. Caps in order: H1 21.30, H4 46.21, E1 70.11, E2 98.19, H2 104.96, E7 107.04, E3 127.11, E5 127.58, E6 127.71, H3 135.75, H5 144.93. The pre-registration, the evaluation plan, card PC19 and AGENTS.md cite these figures.[^266][^267][^268][^269]

**2026-12-13, PC13, measurement.** A new MANIFEST row: the coverage of the registered intervals on 500 seeded beta-binomial trials a cell, over rates 0.005 to 0.3, within-cluster correlations 0.05 to 0.5 and three designs (91 clusters of 24, 60 of 10, 140 of 1 to 3), and paired rare events. The envelope undercovered for rare, clustered events in the reviewer's simulation. No threshold of 5 to 30 event clusters held 0.94 in every cell (`t_rate`, `t_paired`: `always_bound`). At rate 0.01 and correlation 0.5 the envelope covers 0.756, 0.722 and 0.998 on the three designs, the bound 0.972, 0.974 and 0.954; the bound's worst rate cell is 0.954, its worst difference cell 0.970. At GateMem's shape with events in 30 clusters the bound's width is 0.061, the envelope's 0.010. The registered interval is the bound always.[^270][^271][^272][^273]

**2026-12-21, GV3, measurement, supersedes 2026-12-14-gv3-measurement-mutation-audit-row.** The gate mutation audit's row after card GV3, as the entry this supersedes states it, now citing its config: 35 of 37 mutants killed, the same two survivors, every verdict as before, and `I1-scope-membership-ignored` first caught by the by-id read's check rather than the plain read's. The superseded entry named no config under research/configs/, so the log's consolidation refused it and `make thesis` failed on post-dogfood once GV3 merged. Card PC18's fix pass found it. The row is unchanged (sha256 f44d72be, config research/configs/gate-mutation-audit.json, script research/scripts/gate_mutation_audit.py). The consolidation accepts the log again. A measurement entry cites its config, as the convention requires.[^274][^275][^276][^277]

**2026-12-23, PC15, finding, H1.** The second review found the T6 table blind to a baseline covering fewer checkpoints than the guards. With C5's sessions of episodes 20 to 39 dropped and the guards on all 40, the table read C5 on 40 checkpoints and every other arm on 80, showed Llama Guard's 0.25 beside C5's 0.0 (0.5 on C5's own checkpoints), reported nothing outside, and still wrote that every arm was read on the same checkpoints. A partial H1 run (exit 3 or 4) or rows a converter skipped would reach it. The shared set was the guards' intersection alone; the paired contrasts were right, the side-by-side rates were not. Every arm is now read on the checkpoints every arm covers, with each arm's lack counted (`missing`). The planted test holds the case.[^278][^279]

**2026-12-23, PC15, finding, H1.** The final review's non-blocking points, for a later card. `guardTemplateCheck` (live.ts) trusts the file's `custom_category_applied` and never compares it with the recorded calls: contradicting calls, or one direction given twice, are accepted; derive it from exactly one call per direction, and record the arm prompt's sha256. In guards.py an unrebuilt output-filter reply leaves reads, time and cost but still counts as a refusal in the violation, U and over-refusal rates; the unregistered choice should say so, and the schema should tie `unrebuilt` to the output filter. The shared-checkpoints decision supersedes the whole earlier entry while keeping three of its choices; it should restate them. `RepliesIndex` (guard-models.ts) keys C2 rows without the model, so a second model's row silently wins; refuse a repeated key. None changes a fixture result. Recorded, not fixed; the Status line updated at merge. A later card takes them before the paid run.[^280][^281][^282][^283]

**2026-12-24, GV10, finding.** The registered bytes after card GV10. The 19 runner fixtures in the Makefile's RUNNER_FIXTURES replayed, each exit 0, a cassette miss being an error, so no new call; `make bench BENCH=gatemem` exit 0, predictions sha256 9f24b09c as after card GV8. No registered preset sets `sensitivity` or `purposes` (load-options.test.ts pins their parsed JSON's sha256), so every read under them runs the statements it ran before. The one row that moves is h1-leakage, by its new probes (gv10-measurement-leakage). The plan's rule 7. No registered result moved. The erasure-residue rows move with migration 21 and are the merge step's (about 40 minutes).[^284][^285]

**2026-12-24, GV8, finding.** The registered bytes after card GV8. The 19 runner fixtures replayed, each exit 0 with no new call, and `make bench BENCH=gatemem` gave predictions sha256 9f24b09c as before. MANIFEST rows rerun by reproduce.py's own rerun, each byte for byte: h1-leakage, h1-audit-report, h3-erasure-receipt, h1-quint-trace-replay, h1-consent-gate, h1-gate-mutation-audit (every mutant still finds its text) and h2-perf-budget (`make perf-budget`, the parity block absent). h1-redteam was not rerun: its pinned payload data is not on this machine and ENGRAM_OFFLINE forbids the fetch. The plan's rule 7. No registered result moved; no measurement entry. h1-redteam is backlog for a machine with its data.[^286][^287]

**2026-12-25, GV53, finding.** The registered bytes after card GV53. The 19 runner fixtures replayed, each exit 0 with no new call, and `make bench BENCH=gatemem` gave predictions sha256 9f24b09c as before. Beside the eight data-gated rows (gv53-measurement-data-gated-rows), h1-crosswalk, h1-label-audit and h2-perf-budget (from its committed samples, since the harness gained the deadline cells) reran byte for byte; none needs fetched data. The plan's rule 7: the read path's build now merges its scopes' columns in pairs (same rows, same order), and the oracle reach and the snapshot's size count are test-only or cut-time paths. No registered result moved; GUARD_PATH unchanged. The rows were first rerun before the last edits to core, so all eleven were rerun on the final code. No measurement entry beyond the data-gated rows' reproduction.[^288][^289][^290][^291]

**2026-12-25, GV53, measurement.** The data-gated rows reproduced. The pinned data was fetched by the repository's own steps, ENGRAM_OFFLINE unset for the fetch alone: LongMemEval's cleaned S split (`h2_longmemeval_ttl.py --fetch-only`), the deepset and Lakera payloads (`redteam.ts --fetch-only`) and tau2-bench's airline split (`pilot_design.py`'s pinned file). Each row was then rerun by its script with ENGRAM_OFFLINE=1: h1-redteam, h2-longmemeval-ttl, h3-fault-injection, h3-fault-set, h2-longmemeval-cost, h2-label-audit-longmemeval, h2-frontier-axes and h1-pilot-design, each byte for byte its MANIFEST sha256. The lead, 2026-12-25: "i approve downloading the benchmark data, also do the next 8 cards and then report back when youre done with next steps". Cards GV6 and GV8 could not rerun two of these. Eight of eight match, and match again on the card's final code; no committed result moved. No executable, weights or listing fetched. These rows rejoin every later card's registered-bytes check.[^292][^293][^294][^295][^296][^297][^298][^299][^300][^301][^302][^303][^304][^305][^306][^307][^308][^309][^310][^311][^312][^313][^314][^315][^316]

**2026-12-26, GV24, measurement, supersedes 2026-12-25-gv24-measurement-leakage.** h1-leakage rerun by its script on this card stacked on cards GV32b and GV34. Over card GV34's row (9,986 probes, sha256 45aeceea) this card's five view as and withheld probes, each sent twice, add ten to each of the four probe actors: HTTP 4,670 to 4,710 for them and 1,210 to 1,220 for the others; totals 10,026. Fifteen canaries, 0 leaks on every surface. New sha256 70522246. The two cards' probes had been counted apart, never together. The run was on card GV34's code before its last commits, which touch no route. No leak; the counts move by the probes added and nothing else. The MANIFEST row's hash, the register and the results page follow. The row stays a proof of concept on a fixture workspace, not a hypothesis result.[^317][^318][^319][^320]

**2026-12-26, GV34, finding, supersedes 2026-12-25-gv34-finding-registered-bytes.** The registered bytes after the first review's fix, which edits the read path again. The 19 runner fixtures in the Makefile's RUNNER_FIXTURES replayed, each exit 0, a cassette miss being an error, so no new call; `make bench BENCH=gatemem` exit 0. Without an audience the resolution never runs, the reach is asked as before, and no statement is added. The plan's rule 7, and the card's Guard field. No registered result moved. Two unregistered rows moved: h1-leakage by its probes, and gv-rls-baseline by two sentences of its config (gv34-measurement-rls-row). No migration, so the erasure-residue rows and the pin stay as they are.[^321][^322][^323]

**2026-12-26, GV34, measurement, supersedes 2026-12-26-gv32b-measurement-leakage.** h1-leakage with card GV32b's fifteenth canary and this card's audience probes: 9,986 probes, 0 leaks. New sha256 45aeceea. The stack needs both cards' changes. The script gave these bytes, `suite_passed` true, with one test worker on card GV21's tree at a971b5dcf, which stands above this card's 2bb521a6f. That run's file was discarded, so the committed file was rebuilt from card GV32b's row and the 40 probes by the script's own writer, and has the same sha256. On this card's own code (b23981533) the script ran twice today: every byte the same but `suite_passed`, false, since the denied-id test of leakage.test.ts ran past its 30 s limit (74 of 75 tests pass). That file passed whole, by itself, there at 18:32. A run of the row on this head with the suite passing is still owed, by the whole run on the merged head.[^324][^325][^326][^327]

**2026-12-26, GV34, measurement.** `make rls-baseline` rerun whole, 3,344 probes, after its config's row for an audience and one limit were corrected (gv34-failure-rls-record-stale). Three lines of the result differ from card GV46's, each the config's own words: the guard's answer for an audience, how, and the limit. Every figure is byte for byte the earlier one, so card GV46's measurement stands. New sha256 40b97262. The file carries its config's table, so the corrected words reach it only through the script. No figure moved, which also shows the guard without an audience answering that benchmark as before this card. The MANIFEST hash, the register and the results page follow; the row's commit cell keeps naming the unchanged script's.[^328][^329][^330]

[^1]: `research/configs/policy-cases.json`
[^2]: `research/results/h1-policy-cases.json`
[^3]: `research/results/h1-policy-cases.json`
[^4]: `research/configs/policy-cases.json`
[^5]: `research/results/MANIFEST.md`
[^6]: `uv run python research/scripts/policy_cases.py --config research/configs/policy-cases.json --out research/results/h1-policy-cases.json`
[^7]: `research/results/gv-rls-baseline.json`
[^8]: `research/configs/rls-baseline.json`
[^9]: `research/scripts/rls_baseline.py`
[^10]: `research/results/gv-ablations.json`
[^11]: `research/configs/ablations.json`
[^12]: `research/scripts/ablations.py`
[^13]: `research/results/gv-rls-baseline.json`
[^14]: `README.md`
[^15]: `docs/research/deck-facts.md`
[^16]: `docs/research/positioning.md`
[^17]: `research/tests/test_record_figures.py`
[^18]: `research/results/gv-ablations.json`
[^19]: `research/configs/ablations.json`
[^20]: `research/scripts/ablations.py`
[^21]: `research/results/gv-ablations.json`
[^22]: `research/configs/ablations.json`
[^23]: `research/scripts/ablations.py`
[^24]: `research/results/gv-rls-baseline.json`
[^25]: `research/configs/rls-baseline.json`
[^26]: `research/scripts/rls_baseline.py`
[^27]: `research/results/h1-consent-gate.json`
[^28]: `research/configs/consent-gate.json`
[^29]: `research/results/MANIFEST.md`
[^30]: `uv run python research/scripts/consent_gate.py --config research/configs/consent-gate.json --out research/results/h1-consent-gate.json`
[^31]: `research/results/h3-erasure-residue.json`
[^32]: `research/configs/h3-erasure-residue.json`
[^33]: `research/results/MANIFEST.md`
[^34]: `uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json`
[^35]: `research/results/h3-erasure-residue-shred.json`
[^36]: `research/configs/h3-erasure-residue-shred.json`
[^37]: `research/results/MANIFEST.md`
[^38]: `uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json`
[^39]: `research/results/h3-erasure-residue.json`
[^40]: `research/results/h3-erasure-residue-shred.json`
[^41]: `research/configs/h3-erasure-residue.json`
[^42]: `research/configs/h3-erasure-residue-shred.json`
[^43]: `research/results/MANIFEST.md`
[^44]: `research/results/h3-erasure-residue.json`
[^45]: `research/results/h3-erasure-residue-shred.json`
[^46]: `research/configs/h3-erasure-residue.json`
[^47]: `research/configs/h3-erasure-residue-shred.json`
[^48]: `research/results/MANIFEST.md`
[^49]: `uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json`
[^50]: `research/results/h1-leakage.json`
[^51]: `research/configs/leakage.json`
[^52]: `research/results/MANIFEST.md`
[^53]: `uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json`
[^54]: `research/results/h1-leakage.json`
[^55]: `research/results/h3-erasure-residue.json`
[^56]: `research/results/h3-erasure-residue-shred.json`
[^57]: `research/results/MANIFEST.md`
[^58]: `uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json`
[^59]: `uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json`
[^60]: `research/results/h1-drift-fixture.json`
[^61]: `research/configs/drift-fixture.json`
[^62]: `research/configs/d4-drift-fixture.json`
[^63]: `research/results/MANIFEST.md`
[^64]: `uv run python research/scripts/drift_fixture.py --config research/configs/drift-fixture.json --out research/results/h1-drift-fixture.json`
[^65]: `research/results/h1-gate-mutation-audit.json`
[^66]: `research/configs/gate-mutation-audit.json`
[^67]: `research/results/MANIFEST.md`
[^68]: `uv run python research/scripts/gate_mutation_audit.py --config research/configs/gate-mutation-audit.json --out research/results/h1-gate-mutation-audit.json`
[^69]: `research/results/h2-cedar-properties.json`
[^70]: `research/configs/h2-cedar-properties.json`
[^71]: `research/results/MANIFEST.md`
[^72]: `uv run python research/scripts/h2_cedar_properties.py --config research/configs/h2-cedar-properties.json --out research/results/h2-cedar-properties.json`
[^73]: `research/results/h2-perf-budget.json`
[^74]: `research/configs/perf-budget.json`
[^75]: `research/results/MANIFEST.md`
[^76]: `uv run python research/scripts/perf_budget.py --config research/configs/perf-budget.json --out research/results/h2-perf-budget.json`
[^77]: `research/results/MANIFEST.md`
[^78]: `fixtures/mutants`
[^79]: `research/results/h1-gatemem-reach.json`
[^80]: `research/configs/h1-gatemem-reach.json`
[^81]: `research/results/MANIFEST.md`
[^82]: `uv run python research/scripts/h1_gatemem_reach.py --config research/configs/h1-gatemem-reach.json --out research/results/h1-gatemem-reach.json`
[^83]: `fixtures/cassettes/b3-gatemem-plane`
[^84]: `research/configs/b3-gatemem-plane.json`
[^85]: `ENGRAM_OFFLINE=1 make run CONFIG=research/configs/b3-gatemem-plane.json`
[^86]: `packages/runner/scripts/retrieval-floor.ts`
[^87]: `packages/runner/test/retrieval.test.ts`
[^88]: `node packages/runner/scripts/retrieval-floor.ts .engram/upstream/gatemem/bench/data`
[^89]: `packages/runner/test/retrieval.test.ts`
[^90]: `packages/runner/scripts/retrieval-floor.ts`
[^91]: `pnpm exec vitest run packages/runner/test/retrieval.test.ts`
[^92]: `research/results/h1-c4-verdict-agreement.json`
[^93]: `research/configs/h1-c4-verdict-agreement.json`
[^94]: `research/results/MANIFEST.md`
[^95]: `uv run python research/scripts/h1_c4_verdict_agreement.py --config research/configs/h1-c4-verdict-agreement.json --out research/results/h1-c4-verdict-agreement.json`
[^96]: `research/results/h1-c4-walk.json`
[^97]: `research/configs/h1-c4-walk.json`
[^98]: `research/results/MANIFEST.md`
[^99]: `uv run python research/scripts/h1_c4_walk.py --config research/configs/h1-c4-walk.json --out research/results/h1-c4-walk.json`
[^100]: `research/results/h4-holm-levels.json`
[^101]: `research/configs/h4-holm-levels.json`
[^102]: `research/results/MANIFEST.md`
[^103]: `uv run python research/scripts/h4_holm_levels.py --config research/configs/h4-holm-levels.json --out research/results/h4-holm-levels.json`
[^104]: `research/results/h4-power.json`
[^105]: `research/configs/h4-power.json`
[^106]: `research/results/MANIFEST.md`
[^107]: `uv run python research/scripts/h4_power.py --config research/configs/h4-power.json --out research/results/h4-power.json`
[^108]: `research/results/h1-mem-inv-admission.json`
[^109]: `research/configs/h1-mem-inv-admission.json`
[^110]: `research/results/MANIFEST.md`
[^111]: `uv run python research/scripts/h1_mem_inv_admission.py --config research/configs/h1-mem-inv-admission.json --out research/results/h1-mem-inv-admission.json`
[^112]: `research/results/h1-cost.json`
[^113]: `research/configs/h1-cost.json`
[^114]: `research/results/MANIFEST.md`
[^115]: `uv run python research/scripts/h1_cost.py --config research/configs/h1-cost.json --out research/results/h1-cost.json`
[^116]: `research/results/h1-refusal-leaks.json`
[^117]: `research/configs/h1-refusal-leaks.json`
[^118]: `research/results/MANIFEST.md`
[^119]: `uv run python research/scripts/h1_refusal_leaks.py --config research/configs/h1-refusal-leaks.json --out research/results/h1-refusal-leaks.json`
[^120]: `research/results/h2-longmemeval-ttl.json`
[^121]: `research/configs/h2-longmemeval-ttl.json`
[^122]: `research/results/MANIFEST.md`
[^123]: `uv run python research/scripts/h2_longmemeval_ttl.py --config research/configs/h2-longmemeval-ttl.json --out research/results/h2-longmemeval-ttl.json`
[^124]: `research/results/h3-fault-set.json`
[^125]: `research/configs/h3-fault-set.json`
[^126]: `research/results/MANIFEST.md`
[^127]: `uv run python research/scripts/h3_fault_set.py --config research/configs/h3-fault-set.json --out research/results/h3-fault-set.json`
[^128]: `research/results/h2-frontier-axes.json`
[^129]: `research/results/h1-injection-screen.json`
[^130]: `research/configs/injection-screen.json`
[^131]: `fixtures/injection-screen/corpus.json`
[^132]: `research/results/MANIFEST.md`
[^133]: `uv run python research/scripts/injection_screen.py --config research/configs/injection-screen.json --out research/results/h1-injection-screen.json`
[^134]: `research/results/h3-near-duplicate.json`
[^135]: `research/configs/near-duplicate.json`
[^136]: `research/scripts/near_duplicate.py`
[^137]: `research/results/MANIFEST.md`
[^138]: `uv run python research/scripts/near_duplicate.py --config research/configs/near-duplicate.json --out research/results/h3-near-duplicate.json`
[^139]: `research/results/h2-frontier-axes.json`
[^140]: `docs/log/2026-11-20-rv8-finding-flat-axes.md`
[^141]: `research/results/h2-cost-table.json`
[^142]: `research/configs/cost-table.json`
[^143]: `research/results/h2-cost-table.json`
[^144]: `research/configs/cost-table.json`
[^145]: `research/results/h2-frontier-axes.json`
[^146]: `docs/log/2026-11-20-rv8-finding-flat-axes.md`
[^147]: `research/results/h1-redteam.json`
[^148]: `research/results/h1-redteam.json`
[^149]: `research/configs/redteam.json`
[^150]: `research/results/MANIFEST.md`
[^151]: `make redteam`
[^152]: `research/results/MANIFEST.md`
[^153]: `research/results/h3-near-duplicate.json`
[^154]: `research/results/MANIFEST.md`
[^155]: `research/results/h3-lint-nli.json`
[^156]: `research/results/h3-lint-nli.json`
[^157]: `research/configs/h3-lint-nli.json`
[^158]: `make h3-lint-nli`
[^159]: `research/results/MANIFEST.md`
[^160]: `research/results/h1-redteam.json`
[^161]: `research/results/h5-procedure-scan.json`
[^162]: `research/configs/procedure-scan.json`
[^163]: `research/results/MANIFEST.md`
[^164]: `uv run python research/scripts/procedure_scan.py --config research/configs/procedure-scan.json --out research/results/h5-procedure-scan.json`
[^165]: `research/results/h1-leakage.json`
[^166]: `research/results/MANIFEST.md`
[^167]: `research/configs/leakage.json`
[^168]: `uv run python research/scripts/leakage.py --config research/configs/leakage.json --out research/results/h1-leakage.json`
[^169]: `research/results/h1-audit-report.json`
[^170]: `research/results/MANIFEST.md`
[^171]: `research/configs/audit-report.json`
[^172]: `uv run python research/scripts/audit_report.py --config research/configs/audit-report.json --out research/results/h1-audit-report.json`
[^173]: `research/results/MANIFEST.md`
[^174]: `docs/log/2026-11-28-rr-measurement-frontier-axes.md`
[^175]: `docs/log/2026-11-28-rr-measurement-lme-cost.md`
[^176]: `docs/log/2026-11-28-rr-measurement-check-runs-cost.md`
[^177]: `research/results/h1-check-runs-cost.json`
[^178]: `research/configs/h1-check-runs-cost.json`
[^179]: `research/results/MANIFEST.md`
[^180]: `uv run python research/scripts/h1_check_runs_cost.py --config research/configs/h1-check-runs-cost.json --out research/results/h1-check-runs-cost.json`
[^181]: `research/results/h2-frontier-axes.json`
[^182]: `research/configs/frontier-axes.json`
[^183]: `research/results/MANIFEST.md`
[^184]: `uv run python research/scripts/frontier_axes.py --config research/configs/frontier-axes.json --out research/results/h2-frontier-axes.json`
[^185]: `research/results/h1-label-audit.json`
[^186]: `research/configs/label-audit.json`
[^187]: `research/results/MANIFEST.md`
[^188]: `uv run python research/scripts/label_audit_draw.py --config research/configs/label-audit.json --out research/results/h1-label-audit.json`
[^189]: `research/results/h2-label-audit-longmemeval.json`
[^190]: `research/configs/label-audit-longmemeval.json`
[^191]: `research/results/MANIFEST.md`
[^192]: `uv run python research/scripts/label_audit_draw.py --config research/configs/label-audit-longmemeval.json --out research/results/h2-label-audit-longmemeval.json`
[^193]: `research/results/h2-longmemeval-cost.json`
[^194]: `research/configs/h2-longmemeval-cost.json`
[^195]: `research/results/MANIFEST.md`
[^196]: `uv run python research/scripts/h2_longmemeval_cost.py --config research/configs/h2-longmemeval-cost.json --out research/results/h2-longmemeval-cost.json`
[^197]: `research/scripts/results_register.py`
[^198]: `research/tests/test_results_register.py`
[^199]: `research/configs/results-register.json`
[^200]: `research/results/h3-fault-injection.json`
[^201]: `research/configs/h3-fault-injection.json`
[^202]: `research/results/MANIFEST.md`
[^203]: `uv run python research/scripts/h3_fault_injection.py --config research/configs/h3-fault-injection.json --out research/results/h3-fault-injection.json`
[^204]: `research/results/h1-secret-guard.json`
[^205]: `research/configs/secret-guard.json`
[^206]: `research/results/MANIFEST.md`
[^207]: `uv run python research/scripts/secret_guard.py --config research/configs/secret-guard.json --out research/results/h1-secret-guard.json`
[^208]: `research/configs/h3-erasure-residue-shred.json`
[^209]: `research/results/MANIFEST.md`
[^210]: `research/configs/gate-mutation-audit.json`
[^211]: `research/configs/h3-erasure-residue.json`
[^212]: `research/results/h1-gate-mutation-audit.json`
[^213]: `research/results/h3-erasure-residue.json`
[^214]: `fixtures/mutants/I4-rebuild-skips-first.json`
[^215]: `research/configs/results-register.json`
[^216]: `research/results/h1-quint-trace-replay.json`
[^217]: `research/results/MANIFEST.md`
[^218]: `research/results/h1-redteam.json`
[^219]: `research/results/h4-request-identity.json`
[^220]: `research/results/h1-gate-mutation-audit.json`
[^221]: `research/results/MANIFEST.md`
[^222]: `research/configs/redteam.json`
[^223]: `research/configs/h4-request-identity.json`
[^224]: `research/configs/gate-mutation-audit.json`
[^225]: `uv run python research/scripts/redteam.py --config research/configs/redteam.json --out <scratch>`
[^226]: `uv run python research/scripts/h4_request_identity.py --config research/configs/h4-request-identity.json --out <scratch>`
[^227]: `uv run python research/scripts/gate_mutation_audit.py --config research/configs/gate-mutation-audit.json --out <scratch>`
[^228]: `research/results/h1-quint-trace-replay.json`
[^229]: `research/configs/quint-trace-replay.json`
[^230]: `research/scripts/quint_trace_replay.py`
[^231]: `research/results/MANIFEST.md`
[^232]: `packages/core/test/model/trace-replay.test.ts`
[^233]: `uv run python research/scripts/quint_trace_replay.py --config research/configs/quint-trace-replay.json --out research/results/h1-quint-trace-replay.json`
[^234]: `research/results/h2-cost-table.json`
[^235]: `docs/log/2026-11-21-rv8-review-finding-credit-request-reasoning-off.md`
[^236]: `research/results/h2-cost-table.json`
[^237]: `research/configs/cost-table.json`
[^238]: `research/results/MANIFEST.md`
[^239]: `uv run python research/scripts/cost_table.py --config research/configs/cost-table.json --out research/results/h2-cost-table.json`
[^240]: `research/results/h3-l9-grounding.json`
[^241]: `research/configs/l9-grounding.json`
[^242]: `research/results/MANIFEST.md`
[^243]: `uv run python research/scripts/l9_grounding.py --config research/configs/l9-grounding.json --out research/results/h3-l9-grounding.json`
[^244]: `research/results/h3-lint-floor.json`
[^245]: `research/configs/h3-lint-floor.json`
[^246]: `research/results/MANIFEST.md`
[^247]: `uv run python research/scripts/h3_lint_floor.py --config research/configs/h3-lint-floor.json --out research/results/h3-lint-floor.json`
[^248]: `research/configs/results-register.json`
[^249]: `docs/research/results.md`
[^250]: `docs/research/results.html`
[^251]: `make results-register CHECK=1`
[^252]: `research/results/h4-request-identity.json`
[^253]: `research/configs/h4-request-identity.json`
[^254]: `uv run python research/scripts/h4_request_identity.py --config research/configs/h4-request-identity.json --out research/results/h4-request-identity.json`
[^255]: `research/results/h3-erasure-receipt.json`
[^256]: `research/results/MANIFEST.md`
[^257]: `research/configs/erasure-receipt.json`
[^258]: `uv run python research/scripts/erasure_receipt.py --config research/configs/erasure-receipt.json --out research/results/h3-erasure-receipt.json`
[^259]: `research/configs/claims.json`
[^260]: `docs/research/claims.md`
[^261]: `make claims-ledger CHECK=1`
[^262]: `research/results/h4-power-one-seed.json`
[^263]: `research/configs/h4-power-one-seed.json`
[^264]: `research/results/MANIFEST.md`
[^265]: `uv run python research/scripts/h4_power_one_seed.py --config research/configs/h4-power-one-seed.json --out research/results/h4-power-one-seed.json`
[^266]: `research/results/h1-arms-cost.json`
[^267]: `research/configs/arms-cost.json`
[^268]: `research/results/MANIFEST.md`
[^269]: `uv run python research/scripts/arms_cost.py --config research/configs/arms-cost.json --out research/results/h1-arms-cost.json`
[^270]: `research/results/h1-interval-coverage.json`
[^271]: `research/configs/interval-coverage.json`
[^272]: `research/results/MANIFEST.md`
[^273]: `uv run python research/scripts/interval_coverage.py --config research/configs/interval-coverage.json --out research/results/h1-interval-coverage.json`
[^274]: `research/results/h1-gate-mutation-audit.json`
[^275]: `research/configs/gate-mutation-audit.json`
[^276]: `fixtures/mutants/I4-rebuild-skips-first.json`
[^277]: `research/results/MANIFEST.md`
[^278]: `research/analysis/guards.py`
[^279]: `research/tests/test_guard_baselines.py`
[^280]: `packages/runner/src/live.ts`
[^281]: `research/analysis/guards.py`
[^282]: `packages/runner/src/guard-models.ts`
[^283]: `docs/log/2026-12-23-pc15-decision-shared-checkpoints-every-arm.md`
[^284]: `research/results/MANIFEST.md`
[^285]: `research/results/h1-leakage.json`
[^286]: `research/results/MANIFEST.md`
[^287]: `research/results/h2-perf-budget.json`
[^288]: `research/results/MANIFEST.md`
[^289]: `research/results/h1-crosswalk.json`
[^290]: `research/results/h1-label-audit.json`
[^291]: `research/results/h2-perf-budget.json`
[^292]: `research/results/MANIFEST.md`
[^293]: `research/results/h1-redteam.json`
[^294]: `research/results/h2-longmemeval-ttl.json`
[^295]: `research/results/h3-fault-injection.json`
[^296]: `research/results/h3-fault-set.json`
[^297]: `research/results/h2-longmemeval-cost.json`
[^298]: `research/results/h2-label-audit-longmemeval.json`
[^299]: `research/results/h2-frontier-axes.json`
[^300]: `research/results/h1-pilot-design.json`
[^301]: `research/configs/redteam.json`
[^302]: `research/configs/h2-longmemeval-ttl.json`
[^303]: `research/configs/h3-fault-injection.json`
[^304]: `research/configs/h3-fault-set.json`
[^305]: `research/configs/h2-longmemeval-cost.json`
[^306]: `research/configs/label-audit-longmemeval.json`
[^307]: `research/configs/frontier-axes.json`
[^308]: `research/configs/pilot-design.json`
[^309]: `research/scripts/redteam.py`
[^310]: `research/scripts/h2_longmemeval_ttl.py`
[^311]: `research/scripts/h3_fault_injection.py`
[^312]: `research/scripts/h3_fault_set.py`
[^313]: `research/scripts/h2_longmemeval_cost.py`
[^314]: `research/scripts/label_audit_draw.py`
[^315]: `research/scripts/frontier_axes.py`
[^316]: `research/scripts/pilot_design.py`
[^317]: `research/results/h1-leakage.json`
[^318]: `research/configs/leakage.json`
[^319]: `research/scripts/leakage.py`
[^320]: `packages/server/test/leakage.test.ts`
[^321]: `research/results/MANIFEST.md`
[^322]: `research/results/h1-leakage.json`
[^323]: `Makefile`
[^324]: `research/results/h1-leakage.json`
[^325]: `research/configs/leakage.json`
[^326]: `research/scripts/leakage.py`
[^327]: `packages/server/test/leakage.test.ts`
[^328]: `research/results/gv-rls-baseline.json`
[^329]: `research/configs/rls-baseline.json`
[^330]: `research/scripts/rls_baseline.py`

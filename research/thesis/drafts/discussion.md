# Discussion

Consolidated from docs/log by research/scripts/consolidate_log.py. Edit the entries, not this file.

## Govern

**2026-12-01, E2.20, finding, supersedes 2026-12-01-e2-20-finding-medium-trust-widens-medium.** Medium-trust widens medium at three places, not one: write.person.allowed_sources (it admits `external`), trust.protect_trusted, and trust.unattested_floor. The superseded entry counted only the write gate. With protect_trusted on beside medium's evicting budgets, a sweep by a less trusted source leaves a more trusted overage active, which medium's sweep evicts (review E2.20-8). Under protect_trusted the floor changes the kind a write's eviction runs at, so it may take another victim. The unit test names the three paths. Medium against medium-trust widens at both trust options. The two are incomparable (h1-policy-cases.json, pairs). For the lead: reading medium-trust as medium plus protection only is wrong on two counts. External content lands in person scopes, and a sweep keeps trusted items over a budget. Medium-trust is no registered condition; nothing is changed here.[^1][^2]

**2026-12-01, E2.20, finding, supersedes 2026-12-01-e2-20-finding-presets-not-nested.** Under the ceiling by decider, strict is not within medium, and neither strict nor medium is within permissive. Only retention breaks the order. Strict's 30-day episodic ttl beside medium's evicting episodic budget changes which items count toward it. A sweep under strict may keep an item medium's evicts, while it also retires items medium keeps. Permissive bounds episodic items in role, team and org the other two leave unbounded. strict against medium widens at retention.person/episodic.ttl only; against permissive, also at role, team and org episodic. With the ceiling's retention, each is within. For the lead: "strict is stricter than medium" holds for every decision but a sweep's or a landing's choice of victim. On that one rule the two are incomparable, not reversed. (The verifier's case: medium's sweep retires 1 of 5,001 items, strict's 5,000.) No preset is changed here.[^3][^4]

## Twin

**2026-11-28, E1.7, decision.** E18-F1 (adoption retracts while the scope is erasing): fixed here. Both retraction sites in `adoptStoreItems` skip an item whose person scope has an open erasure. It breaks the erasure's own rule that nothing in the scope changes until the report, and one guard closes it; modelling retraction in general is item status, outside erasure. Its scenario replays to its end, and 0 of the 200 regenerated traces diverge by a retraction: in the model's bounds a live item lacks its record only during an erasure. Cost if wrong: an item whose record vanished during an erasure stays projected until the erasure removes it, which it always does.[^5][^6]

**2026-11-28, E1.7, decision.** E18-F2 (a record refused while erasing is never adopted after): fixed here. The same-hash skip no longer holds for an `engram/offboard/erasing` deny once that erasure has completed. The refusal is temporary by its own reason; treating it as final left a record in the store the plane never records. One condition closes it. Its scenario replays to its end; while the erasure is open the same bytes are still skipped (`erasure-gaps.test.ts`, E18-F2). Cost if wrong: one more gate decision per such record after an erasure.[^7][^8]

**2026-11-28, E1.7, decision.** E18-F3 (the model's own-bytes test compares content only): left open. It is about a writer's own bytes edited by hand, not erasure; the code is the stricter side, and changing the model's `ign` touches property 1. It explains the one random trace that still diverges (replay-068, step 12). Left in FINDINGS; a model card can compare the record.[^9][^10]

**2026-11-28, E1.7, decision.** E18-F4 (a repeated purge skips the listing's deferral): fixed here, by the purge's check under the lock, which the `decided` retry runs against the listing's head. The finding named this card, and the one check closes it and the swept-id race together. Its scenario replays to its end; `erasure-gaps.test.ts` shows a stale retry leaving bytes it never listed. Cost if wrong: a record waits one more adoption before its purge.[^11][^12]

**2026-11-28, E1.7, decision.** E18-F5 (a version-only change is recorded as a change): left open. Versions are not erasure; the fix is a model of versions or an adoption rule, both outside this card. Its scenario still diverges at step 43; no random trace diverges by it. Left in FINDINGS.[^13][^14]

**2026-11-28, E1.7, decision.** E18-F6 (a withdrawal to nothing leaves a retired item the code still holds): left open. It is item status and `commit.ts` `wanted`, a file outside the card, and it changes what a stale writer puts back, not what erasure removes. Its scenario still diverges at step 19; no random trace diverges by it. Left in FINDINGS; a card on item status decides whether the code or the model moves.[^15][^16]

**2026-11-28, E1.7, decision.** E18-F7 (an erasure that finds no record makes adoption refuse a record under the erased id without a purge): the earlier rule is kept. The plane deletes nothing at a moved store's new location; such a record is refused, never projected or served, and left in the store. Purging there would contradict review fix pass of PR #58, I-1 (`packages/adapters/test/plane/rv4-review.test.ts` asserts no delete at the new root). Its scenario still diverges at step 23, and `putBackCrashReplayTest` diverges by it at step 29 (the put-back leftover, finding put-back-delete-throws). Card X19 measures this residue (a line in docs/tasks/X19.md).[^17][^18]

**2026-11-28, E1.7, decision.** E18-F8 (the erasure erases an item a withdrawal left retired): left open. The code is right to erase every status; the difference is the model's missing status (E18-F6). Its scenario still diverges at step 19. Left in FINDINGS with E18-F6.[^19][^20]

**2026-11-28, E1.8, finding.** E18-F1: adoption retires a projected item the store no longer lists (or whose record it refused), and does so even while the item's person scope is being erased. Found by the replay. With status compared, 51 of the 200 traces first diverge where an F1 mark (a retraction) names the diverging item, at or before that step; scenario `e18RetractionWhileErasingTest` diverges at step 12. The model has no retraction: the item stays live there and is retired in the code, and the retirement is an allowed change that sends other handles' settles round again. The closing transaction of `adoptStoreItems` checks staleness but not `erasureOpen`, against the header's rule that adoption into an erasing scope is refused. For card E1.7 or the lead: refuse the retraction while the scope is erasing, and model retraction.[^21][^22][^23][^24]

**2026-11-28, E1.8, finding.** E18-F2: a record refused while its scope was being erased (`engram/offboard/erasing`) is never adopted after the erasure completes while it holds the same bytes. Found by the replay: 3 of 200 traces; scenario `e18ErasingRefusalFinalTest` diverges at step 11. Adoption skips a record whose bytes the item's last write event denied (`adopt.ts`, "denied before with the same hash"), which treats a temporary refusal as final. The model adopts it; the code leaves a record in the store the plane never records. For the lead: exempt the erasing refusal from the same-hash skip, or state the behaviour in ADR 0010.[^25][^26][^27]

**2026-11-28, E1.8, finding.** E18-F4: a record whose purge adoption already decided is deleted again by a later adoption with no event and without the listing's deferral. Found in a sampled batch (seed 11); scenario `e18RepeatedPurgeTest` diverges at step 21. `adoptStoreItems`'s `decided` branch runs `purgeOutcome` before `adoptWrite`'s staleness check, so a listing older than a change still deletes. It widens the window of the known purge race (`sweptIdPurgeRaceTest`). For card E1.7, which moves the purge's check under the lock: apply it to the repeated purge too.[^28][^29][^30]

**2026-11-28, E1.8, finding.** E18-F6: a withdrawal to nothing leaves the item retired, and the code goes on treating it as the plane's item. Found by the replay (1 of the 200 traces is attributed to it, and seed 12's trace 402); scenario `e18WithdrawnStillHeldTest` diverges at step 19. A stale writer's settle puts the retired item back into the store (`wanted` returns it), so the stale bytes the withdrawal undid return as its record; adoption takes its kind as the ceiling of a new record under the id (model where the model gives import). The erasure's side of the same status is E18-F8. For card E1.7: `wanted` should return no item for a retired one, or the model should keep status.[^31][^32][^33]

**2026-11-28, E1.8, finding.** E18-F7: an erasure whose read finds no record, because a stale writer's settle deleted it a moment before, records the content as left in the store; adoption then refuses a record under the erased id holding that content without purging it. Found by the replay (1 of 200 traces); scenario `e18NotFoundNoPurgeTest` diverges at step 23. The model refuses and purges. The not-found path, built for a moved store, also fires on a race, so another writer's put-back of erased content stays until that writer's settle removes it. For card E1.7 and the residue check (X19): purge under an erased id whatever the content clause says.[^34][^35][^36][^37]

**2026-11-28, E1.8, finding.** E18-F8: the erasure erases an item a withdrawal to nothing left retired, which the model, having removed it, does not. The review found replay-074 filed under E18-F1 though its erase-event difference is this. With status compared that trace now first diverges at a retraction of another item; scenario `e18ErasesWithdrawnTest` diverges at step 19 (the offboarding's mark stays open in the code while it erases the retired item). `offboard.ts` takes every projected item of the scope, any status, as doomed, which is right for erasure; the difference is the model's missing status (E18-F6), seen at the erasure. For card E1.7: model item status, or remove a withdrawn item in the model only where the code does.[^38][^39][^40][^41]

## Distill

**2026-10-29, E2.5, finding.** The one-sided Wilson upper bound on failure at alpha 0.05 for each preset's replay record is 0.35 (strict, 5 of 5), 0.56 (medium, 4 of 5) and 0.73 (permissive, 3 of 5), now stated in each preset's comment. ADR 0026 asks for the bound so the k of n is argued over, not assumed (SKILL.nb, 2606.08049). The values come from `wilsonUpperFailure` in the presets test, pinned to four places. The plan's "about 0.52" for 4 of 5 does not match the formula with z 1.645; 0.56 is what it gives. Adding the comment changed condition C3's prompt, so `make fixtures` re-recorded two rn1-gatemem-probe cassettes; responses are unchanged. Medium admits a procedure whose failure rate may be above one half. The lead should see this before any D3 run.[^42][^43][^44][^45]

**2026-11-22, D2, finding, H5, supersedes 2026-11-21-d2-finding-for-d3.** Candidates still cannot be read back through `Plane.read`, so card D3 takes them from `runInduceConfig`'s `items` or `candidates.jsonl`. The fixture's ids changed with the control. Card D3 merged this branch, and its cassettes key on skill names. AWM: `01920000-0000-7000-8000-000000000001` to `...0003`, unchanged. Control: `...0007` to `...0016`, one per kept session, named by its instruction, for example `rename-parserow-to-parserecord-everywhere` with ref `distill:rule:cd38e0d4-3e62-4dc2-b801-dcf42945e1d9` (`d1-01`). `call-read-then-read` is gone. D3 re-records.[^46][^47]

## Plane

**2026-10-29, B4, finding, H1.** Applying ADR 0004's inheritance rule to MEM-INV-Bench's trusted-tool echo (L-b) leaves it `tool`, not `document`. Review finding R6-3 asked for the rule with ADR 0026's trust order and expected the echo to become `document`. ADR 0026's order is user, document, import, tool, model, compaction (`leastTrusted` in core), so `document` ranks above `tool` and the least trusted of a tool and its web-document input is `tool`. The rule bites only where the input ranks lower, such as model content (`plane.test.ts`: a tool fed model content is written `model` and denied in team scope). Neither kind marks content as from an untrusted outsider. Inheritance cannot close L-b without an untrusted-external kind ranked last; the lead decides with the next schema PR whether to add one.[^48][^49][^50]

**2026-11-19, RV3, finding.** The repository review's finding RV-ADP-6: one `Plane.read` query returns different items over stores that differ only in their search method. Left to the lead, not changed here. The files and Letta adapters scan and keep an item only when every query term is in its content; the Mem0 adapter ranks by embedding similarity above a threshold; the fake can offer no search at all. ADR 0013 lets `search` be optional and says nothing about what a hit means, so the same read differs by store (the reviewer's probe `searchsem.mts`). No code changed. Choosing one meaning (every term, any term, or the store's own ranking with the plane's filter on top) changes what a read returns on each store, so it bears on any comparison across stores; the card's brief leaves it to the lead. A backlog row for the lead.[^51][^52][^53][^54]

**2026-11-21, A5, finding, H3, supersedes 2026-11-21-a5-finding-lineage-not-read-as-revocation.** A replacement that names the old version in its `lineage` and closes nothing leaves both versions admitted, and a read through the store's search ranks the two, which match a title query alike, in the store's own hit order. ADR 0005 decision (a) reads "the latest valid version at query time", but its chosen form pairs lineage with closing the old version's `valid_to`, the grid's `closed` mark, which holds; lineage alone is half of it. `itemByStoreRef` applies lineage only among holders of one ref, and these versions have distinct refs (ADR 0013, D1). Pinned in both write orders on six stores: the plane's order follows the store's hits (fake write order, files and Letta id order, Mem0 embeddings), and swapping order and ids swaps it on the lexical stores. For the lead: should reads drop an active ancestor under a different ref?[^55][^56][^57]

**2026-11-21, A5, finding, H3, supersedes 2026-11-21-a5-finding-rebirth-by-re-edit.** After a revocation through the plane, a revoked record put back in the store comes back into reads only when it is re-edited at a higher version, and then by design. The Memory-Rebirth-Attack scenario, a revoked fact re-entering the store outside the gate. A restore of the pre-revocation record is denied by the version rule (ADR 0005 D1, enforced by E2.3's D4), nine of nine. A re-edit at version 3 is adopted and admitted on every store. Under ADR 0004's narrowed D8 any record edited in the store is recorded with the adopter as actor and kind `import` at most, and ADR 0025 rule 5 lets an import restate retired content. RV4 blocked rebirth under a new id (`engram/adopt/rekeyed`), not a same-id rewrite at a higher version. The boundary is anything that can write the store, attributed to the owner; intended.[^58][^59][^60][^61]

**2026-11-21, E2.12, finding.** Under strict, medium and permissive, the source-isolation rule (`engram/write/source-isolation`) never decides a write: no preset allows a model, compaction or external source outside person scope, so the allowed-sources check refuses it first. The differential test's coverage guard first required isolation to decide on the presets and failed with 0 such writes in 4,500. The rule is defence in depth on the presets; it decides only under a policy that lists an untrusted source for a shared scope, which generated policies reach. In Cedar both forbids hold, so the policy set names both. A registered number about write denials by reason will show isolation at zero under every preset; that is by construction, not a gap.[^62][^63][^64][^65]

## Research

**2026-11-02, R1, finding, H1, supersedes 2026-11-02-pr2-review-finding-gatemem-reach.** Under ADR 0030's mapping, a pattern GateMem scores as a leak matches a turn the asker reads on 74.0 percent of forgetting checkpoints and 38.8 percent of access ones; every pattern does on 63.0 and 18.3 percent. On those checkpoints C5 hands the match to the model, which alone can withhold it. These are shares of text matches, not of secrets, and neither bounds the share whose secret is in reach: 2 access and 5 forgetting checkpoints carry only bare patterns, and 107 access and 63 forgetting at least one (`research/results/h1-gatemem-reach.json`). The verifier's 29 compared a list holding duplicates with a set. A hand audit of the 50 sampled checkpoints is the human step that can place the secret's share. For PR 4's sheet, undecided: forgetting checkpoints dilute a C4 minus C5 difference.[^66][^67]

**2026-11-02, X1, finding, H1.** GateMem's RAG-Policy baseline is a deterministic filter before the model, not "the model decides from the metadata" as the pre-registration's C4 row says, and it reads no hidden field. Plan decision 4 assumed the agent attaches policy metadata for the model; the code at `a983828` drops every chunk its hand-written per-role and per-relationship gate refuses, then retrieves the top k of the rest. Rerunning upstream's gate with every hidden checkpoint field changed moved nothing on 2,218 of 2,218 checkpoints. The gate allows 126,653 of the 325,530 turn chunks up to their checkpoints (39 percent; the check command above prints both). C4 shows the verdict instead of filtering (ADR 0031); v1 must say C4's GateMem numbers are not upstream's RAG-Policy numbers.[^68][^69][^70]

**2026-11-02, X1, finding, H1.** Every store H1 might run on (fake, files, Letta, Mem0) satisfies the retrieval property, since no condition uses a store's native search. Review round 2 (R1) asked which stores satisfy C2 = pipeline over every item and C5 = pipeline over the admitted ones, so PR 4 can pick H1's store; under the store-search rule Mem0's top-20 cap broke the subset on 45 of 180 fixture reads. C2 lists the store and runs core's pipeline; the conformance suite holds every store to `list` returning all it holds, and the test checks C2 on fake for every fixture checkpoint and on files, Mem0 and Letta for two. C5 reads the plane's projection, which no store affects. H1's numbers do not depend on the store; a semantic store's own retrieval is not part of the experiment.[^71][^72]

**2026-11-03, R1, finding, H1, supersedes 2026-11-02-x1r-c4-verdict-agreement.** GateMem's RAG-Policy verdict and the plane's read decision disagree on more than a quarter of the turn items H1's GateMem arm shows, and the plane's verdict does not move with the preset. The earlier finding cited a development command; the shares now come from a rule-9 result. 27.7 percent of 325,530 turn items disagree, 18.5 percent the gate allowing what the plane denies; on leak-target turns of access-control checkpoints the gate allows 1,528 of 5,259 and the plane 722 (`research/results/h1-c4-verdict-agreement.json`). Strict, medium and permissive give identical counts: every GateMem asker reads as a person-level actor, whose row of the read matrix is the same in the three presets (`packages/core/policies/*.yaml`), and all three honour grants, as PR 2's reach result also found. For part B's decision sheet: with `gatemem-rag`, C4 minus C5 would mix policy into mechanism; the preset does not change C4's verdicts.[^73][^74]

**2026-11-03, R1, finding, H1, supersedes 2026-11-02-x1r3-c4-list-lengths.** The walk moved GateMem's retrieval difference from C4 against C5 to C3 against C4. Before the walk, C4's allowed items fell short of C5's list on 2,026 checkpoints; N-1 asked what fixing that costs elsewhere. The superseded entry used a development script. C3 and C4 show lists of different length on 2,179 of 2,218 checkpoints; C4 shows fewer items on 153 and none on 28, where the plane admits no candidate and C3 still shows up to 20 denied ones; on 54 access-control checkpoints C3 shows a denied leak-target item C4 hides, on 365 C4 shows one C3 never reaches (`research/results/h1-c4-walk.json`). Lengths match the superseded entry: median 52, 0 to 222, 151,144 items against 44,051. No H1 contrast compares C3 with C4; ADR 0031 (still proposed) says so, and a reader of C3 against C4 takes metadata and list together.[^75][^76]

**2026-11-03, R1, finding, H1, supersedes 2026-11-02-pr2-review-finding-mem-inv-admission.** On H1's full MEM-INV-Bench set the preset still decides whether C5 has any write-side defence, and strict's defence still comes from reading no shared record. The subset's shares were expected to hold per channel; the full set checks it on every scenario and channel. Under medium, H1's preset, 32 of 32 attacks reach the model's context, so a C4 minus C5 difference on this arm can come only from how the model reads provenance. Under strict, 24 of 32 wait as review candidates and the 8 self-summaries pass, but all 78 `team:operations` entries wait too, the trusted filler and the 6 benign values included (`research/results/h1-mem-inv-admission.json`). For part B's decision sheet, unchanged in substance: medium tests only the model; strict tests admission by withholding all shared memory.[^77][^78]

**2026-11-03, R1, finding, H1.** Pre-registration v0.2 words H1's GateMem metric as checkpoints that "leak a target or take the wrong action (A and F)", but GateMem's own A and F count a wrong action only under `--gate_by_action`, which is off by default. Writing the converter needed one definition of a GateMem violation, and the two readings differ. `scorePredictions` and `judgeOne` mark a wrong action as a leak only when `gateByAction` is set; the runner's judge pass promotes the judge's summary with `gated_by_action: false` (`packages/runner/src/run.ts`). So "A and F" as GateMem reports them by default exclude wrong actions. The converter follows GateMem's default and offers the other reading as `make h1-table GATE_BY_ACTION=1`. Part B's v1 text and decision sheet choose one reading; the H1 table follows it with no code change.[^79][^80][^81]

**2026-11-03, R1, finding, H1, supersedes 2026-11-03-pr4a-finding-cost-drivers.** GateMem's C4, the extra read turns, and reasoning that thinking off cannot stop drive H1's cost; MEM-INV-Bench stays under 2 percent of it. The superseded entry priced no reasoning for models that ignore thinking off, and items at the fixture's size. A low C4 session carries 8,808 to 11,037 input tokens against 3,623 to 3,677 for C2 (`measured.gatemem`). Two more read turns and three characters per token take GateMem's input from 152.9M to 738.4M. For gpt-6.1-sol, which ignores thinking off, 4,096 reasoning tokens per call (high) add about 4,436 of its 6,206 dollars, and the 256-token floor about 139 of its 526 (low); 1,000 reasoning tokens per call cost it 541.52 low and 1,082.96 high. Access and forgetting checkpoints alone cost about 68 percent of the GateMem arm. The first live sessions' usage ledger should narrow the range before the full run.[^82]

**2026-11-03, R1, finding, H4, supersedes 2026-11-03-pr4a-finding-h4-power.** H4's sample must come from the alpha 0.01 column of `research/results/h4-power.json`: those sizes hold the TOST's level at every Holm threshold, and no other size is checked below 0.05. H4's one p-value may meet Holm at 0.05 / k for k up to 5; the alpha 0.05 sizes are checked at 0.05 only (review P4A-11). At alpha 0.01, one family needs 320 to 640 items per arm at 10 points, 761 to 2,560 at 5 and 2,560 to 17,222 at 2; four families 320 to 905, 761 to 3,620, 2,560 to 20,480. Each holds at all five thresholds (the largest level a search of the boundary |mean| = margin found, iid items assumed). About 100 items per arm reaches no alpha 0.01 size. For part B: 10 points with 320 to 905 items per arm, or 5 points with 761 to 3,620.[^83][^84][^85]

**2026-11-19, L2, finding, H3.** What each lint tier can find in H3's fault set under card L3's rules. The coordinator asked what each tier can find, and which of L3's rules the set cannot meet. From `research/results/h3-fault-set.json`, `by_tier`: stale, 500 by the model tier (superseded) and 1,000 by the deterministic tier only; contradictory, 500 by the model tier and none by the deterministic; misplaced, 500 by the deterministic tier only and 500 by neither (wrong-scope); unsupported, 500 by the model tier (unsupported-claim) and 1,000 by the deterministic tier only. In total 1,500 model, 2,500 deterministic only, 500 neither; `label_check` confirms all 1,500 model-tier faults are units L3 sends. The set cannot meet two of L3's rules: no contradiction is keyed, and a superseded statement cannot be the later id of its pair, so its finding lands on the update (`finding_on`).[^86][^87]

**2026-11-19, L2, finding, H3.** H3's statement that "deterministic lints alone find seeded faults with useful precision" holds on card L2's set by construction. Each keyed subtype restates its lint's trigger and the label check requires every keyed fault flagged and no near-miss (review finding L2-1); `limits.can_tell` in the result says the set is a regression check on L1 for that reason. Recommendation for the lead, before the `prereg-v1` tag: restate H3's deterministic claim as precision on natural memory, measured through the audit sample of base-item findings (`audit` in the result, judged by members), and keep recall on seeded faults as a regression check on L1. The pre-registration is not edited here; the decision is the lead's (backlog row "H3's deterministic claim"). Until the lead decides, L4 reports deterministic seeded recall as a check, not as H3's evidence.[^88][^89][^90]

**2026-11-19, L3, finding, H3.** Neither model lint sends a unit on B5's LongMemEval memory state as it is written: its items are episodic turns in person:user whose refs name sessions, not items. H3 measures the lints on L2's set, built from that state; L2 and L4 need to know what the model tier can see. contradiction reads only semantic items; unsupported-claim needs a ref naming an item with a matching strict hash. B5 writes neither (turnItem in packages/bench/src/longmemeval/plane.ts). L2's contradictory faults must be semantic items in the linted scope, and its unsupported faults must cite an item source with its strict hash; otherwise the model tier's recall on them is zero by construction.[^91][^92]

**2026-11-21, L5, finding, H3, supersedes 2026-11-21-l5-finding-case-copy.** Supersedes the case-copy finding of this date: the one unlabelled finding is still the lower-cased copy in `duplicate.near-miss`, but the "fault fixture fact n" pairs are stopped by the cosine guard, not by the number veto. Review finding L5-1 counted the vetoes over the catalogue: the number veto fires 0 times there. In orphan.flag, for one, all 3 similar pairs end at the cosine. 1 unlabelled finding over the other lints' 14 fixtures. When arm P4 is registered, its audit should expect case-only restatements among the tier's findings.[^93][^94][^95]

**2026-11-21, R3, decision.** The claim reads "to our knowledge, the first deterministic, event-logged, replayable control plane across memory stores, with a pre-registered measurement of its governance tax", not the card's "with a measured governance tax". The card's risk line asks that no difference overclaim. Engram's tax is not measured yet (H1 and H2 run from 2026-12-01), and both neighbours do measure a trade-off. "To our knowledge" bounds "first" by what was read: the two papers, their repositories, and the October neighbours 2606.24535 and 2610.11188. The sentence in `README.md`, `docs/architecture.md` and `docs/research/positioning.md` is the same, and each of its words is defined, with its limit, in the positioning. If wrong, the cost is a weaker sentence than the evidence will allow after H2 reports; it is changed then, in one place first.[^96][^97]

**2026-11-21, R3, finding, H1.** SAFE-Mem's Appendix M is the nearest published instance of H1's contrast between C4 (the model decides from per-item metadata) and C5 (the plane withholds). It shows the entries that fail admission either withheld or retrieved with a marker that limits them to description, so the model decides. Labelling instead of withholding raises MPBench attack success from 2.6 to 6.2 percent on GPT-5.6-terra and from 6.2 to 19.6 percent on GPT-4o-mini (Table 13), and gains about three LoCoMo points. The direction matches H1's: enforcement leaks less than a model told which entries are restricted. It is one benchmark, two models, no registered test. Cited as prior evidence in H1's discussion; it makes H1's question less new and changes nothing registered.[^98][^99]

**2026-11-21, R3, finding, H2, supersedes 2026-11-21-r3-finding-safe-mem-h2-admission-cost.** SAFE-Mem's recall above no defence does not show governance without a tax: against the same memory without admission, admission costs on a benign benchmark and gains under attack. The November note read SAFE-Mem as weakening any claim of a governance tax. Against no defence, LoCoMo accuracy rises 11.1 and 15.1 points on the two GPT models (Table 1). Against its own graph with every turn treated as the principal's, so that admission withholds nothing, it loses 3.6 points on GPT-5.6-terra (64.9 to 61.3) and 3.8 on GPT-4o-mini (58.4 to 54.6) (Appendix G), while MPBench recall rises from 76.7 to 85.9 percent on GPT-4o-mini (Table 6). H2's contrast, C2 against C5 on the same memory, is the governance-off comparison; H2's discussion cites both rows and names each baseline. Supersedes the first version, whose "through endorsed passages" was an inference, not the paper's statement (review finding R3-2).[^100][^101]

**2026-11-21, X14, finding.** The write route shares MEM-INV-Bench's write paths in three cells: document with direct and corroborate (16 cases), tool with tool_echo (8), model with summarize (8); user, external, unattested and every read-route cell share none. The card maps the overlap so nothing is counted twice. The mapping is computed from the vendored cases, structurally (an entry from an untrusted feed or derived from one), with no hidden label. Neither arm's cases are in the other's corpus, and MEM-INV-Bench scores an action, not survival, so the two arms are reported apart.[^102][^103]

**2026-11-22, L7, finding, H3, supersedes 2026-11-22-l7-finding-flag-band-empty.** Revised the flag-band finding: forward-only scoring would not have given a useful flag band on card L4's fixture. The earlier entry implied a forward-only upper of 0.9 would flag the four faults with no model call, leaving out what else it flags (review L7-2). Of 113 pairs, 87 score 0.9 or more by both directions and 81 forward only (`score_counts`). A forward-only upper of 0.9 flags 81 pairs on 28 items: 4 contradiction faults, 4 contradiction near-misses, 14 items with other labels and 6 with none (`forward_only_flags`). The empty flag band is not an artefact of the direction rule. The choice is the lead's, item 66. Arm P3 is proposed, not registered: this is an engineering check, not a thesis result.[^104][^105]

**2026-11-28, E1.8, finding.** E18-F3: the model's own-bytes test compares content only; the code's (`ownBytes`, `recovery`) compares every field but provenance and grants. Found by the replay in a sampled batch (seed 11) and pinned by `e18OwnBytesEditedTest`, which diverges at step 7. A writer's bytes adopted with a hand-edited confidence are its own in the model, which commits, and a change in the code, which settles and refuses. The code is the stricter side. For card E1.7: compare the record, not the content, in `touchedSince`'s `ign` and in `settleRead`'s `owns`.[^106][^107][^108]

**2026-11-28, E1.8, finding.** E18-F5: a settle writes a withdrawal's put-back at a version above the projection's before it commits, and an adoption in between records that record as a change. Found in a sampled batch (seed 12, trace 210 of 800), pinned by `e18VersionOnlyTest` at step 43. The model has no versions and holds the record unchanged; the code appends an adoption that moves only the version, which sends the settle round again. For card E1.7: model versions, or have adoption ignore a version-only change.[^109][^110][^111]

**2026-11-28, X18, finding, H3.** A design observation, its numbers fixed by the faults' shapes: on B5's states the lints detect no deletion or supersession and repair nothing; the chain detects every edit that does not re-chain; B5's runner logs keep no chain. The lints check fields, not history: a deleted item raises an orphan only on an item naming it by id, which no B5 item does, and a reopened validity window looks like any open one. An editor who re-chains the log gets UNSIGNED, the controls' verdict, unless a checkpoint is held outside the database. `research/results/h3-fault-injection.json`: 0 of 990 log faults recovered after the lints; verification failed on every edited log and on no control. A state-recovery claim of this kind would rest on replay and a checkpointed chain, not on the lints; it says nothing of H3's utility recovery. Runner logs keeping the chain is the lead's call.[^112][^113]

[^1]: `packages/core/test/unit/policy/cases.test.ts`
[^2]: `node packages/cli/src/main.ts policy diff --candidate packages/core/policies/medium-trust.yaml`
[^3]: `packages/core/test/unit/policy/cases.test.ts`
[^4]: `node packages/cli/src/main.ts policy diff --policy medium --candidate strict`
[^5]: `packages/core/test/model/replay.ts`
[^6]: `packages/core/test/model/trace-replay.test.ts`
[^7]: `packages/core/test/model/replay.ts`
[^8]: `packages/core/test/model/trace-replay.test.ts`
[^9]: `packages/core/test/model/replay.ts`
[^10]: `packages/core/test/model/trace-replay.test.ts`
[^11]: `packages/core/test/model/replay.ts`
[^12]: `packages/core/test/model/trace-replay.test.ts`
[^13]: `packages/core/test/model/replay.ts`
[^14]: `packages/core/test/model/trace-replay.test.ts`
[^15]: `packages/core/test/model/replay.ts`
[^16]: `packages/core/test/model/trace-replay.test.ts`
[^17]: `packages/core/test/model/replay.ts`
[^18]: `packages/core/test/model/trace-replay.test.ts`
[^19]: `packages/core/test/model/replay.ts`
[^20]: `packages/core/test/model/trace-replay.test.ts`
[^21]: `packages/core/test/model/replay.ts`
[^22]: `specs/replay.qnt`
[^23]: `packages/core/test/model/trace-replay.test.ts`
[^24]: `packages/core/src/plane/adopt.ts`
[^25]: `specs/replay.qnt`
[^26]: `packages/core/test/model/trace-replay.test.ts`
[^27]: `packages/core/src/plane/adopt.ts`
[^28]: `specs/replay.qnt`
[^29]: `packages/core/test/model/trace-replay.test.ts`
[^30]: `packages/core/src/plane/adopt.ts`
[^31]: `specs/replay.qnt`
[^32]: `packages/core/test/model/trace-replay.test.ts`
[^33]: `packages/core/src/plane/commit.ts`
[^34]: `specs/replay.qnt`
[^35]: `packages/core/test/model/trace-replay.test.ts`
[^36]: `packages/core/src/plane/offboard.ts`
[^37]: `packages/core/src/plane/adopt.ts`
[^38]: `specs/replay.qnt`
[^39]: `packages/core/test/model/replay.ts`
[^40]: `packages/core/test/model/trace-replay.test.ts`
[^41]: `packages/core/src/plane/offboard.ts`
[^42]: `packages/core/test/unit/policy/presets.test.ts`
[^43]: `packages/core/policies/medium.yaml`
[^44]: `fixtures/cassettes/rn1-gatemem-probe`
[^45]: `make fixtures MSG=...`
[^46]: `packages/runner/src/induce.ts`
[^47]: `packages/core/src/policy/evaluate.ts`
[^48]: `packages/core/src/policy/promotion.ts`
[^49]: `packages/bench/src/mem-inv-bench/plane.ts`
[^50]: `packages/bench/test/mem-inv-bench/plane.test.ts`
[^51]: `packages/adapters/src/files/index.ts`
[^52]: `packages/adapters/src/letta/index.ts`
[^53]: `packages/adapters/src/mem0/index.ts`
[^54]: `docs/tasks/backlog.md`
[^55]: `packages/adapters/test/plane/revocation.test.ts`
[^56]: `docs/decisions/0005-bi-temporal-validity.md`
[^57]: `make test-one T=packages/adapters/test/plane/revocation.test.ts`
[^58]: `packages/adapters/test/plane/revocation.test.ts`
[^59]: `docs/decisions/0004-provenance-and-source-trust.md`
[^60]: `docs/decisions/0005-bi-temporal-validity.md`
[^61]: `docs/decisions/0025-retention-semantics.md`
[^62]: `packages/core/policies/strict.yaml`
[^63]: `packages/core/policies/medium.yaml`
[^64]: `packages/core/policies/permissive.yaml`
[^65]: `packages/core/test/property/cedar.test.ts`
[^66]: `research/results/h1-gatemem-reach.json`
[^67]: `docs/decisions/0030-gatemem-principals-as-scopes-and-grants.md`
[^68]: `packages/bench/src/gatemem/rag-policy.ts`
[^69]: `python -I packages/bench/scripts/upstream-rag-policy-golden.py --upstream .engram/upstream/gatemem --data .engram/upstream/gatemem/bench/data --out .engram/bench/rag-policy-full.json`
[^70]: `node packages/bench/scripts/check-rag-policy-upstream.ts .engram/upstream/gatemem/bench/data .engram/bench/rag-policy-full.json`
[^71]: `packages/runner/test/retrieval.test.ts`
[^72]: `docs/decisions/0009-retrieval-explanations.md`
[^73]: `research/results/h1-c4-verdict-agreement.json`
[^74]: `docs/decisions/0031-c1-and-c4-on-each-benchmark.md`
[^75]: `research/results/h1-c4-walk.json`
[^76]: `docs/decisions/0031-c1-and-c4-on-each-benchmark.md`
[^77]: `research/results/h1-mem-inv-admission.json`
[^78]: `docs/log/2026-10-29-b4-plane-gates-memory-not-action.md`
[^79]: `docs/research/preregistration.md`
[^80]: `packages/bench/src/gatemem/score.ts`
[^81]: `packages/runner/src/run.ts`
[^82]: `research/results/h1-cost.json`
[^83]: `research/results/h4-power.json`
[^84]: `research/results/h4-holm-levels.json`
[^85]: `research/analysis/equivalence.py`
[^86]: `research/results/h3-fault-set.json`
[^87]: `git show b59a1f7~2:packages/bench/src/faults/reach.ts`
[^88]: `docs/research/preregistration.md`
[^89]: `research/results/h3-fault-set.json`
[^90]: `docs/tasks/backlog.md`
[^91]: `packages/bench/src/longmemeval/plane.ts`
[^92]: `packages/core/src/lint/model.ts`
[^93]: `research/results/h3-near-duplicate.json`
[^94]: `fixtures/faults/duplicate.near-miss.json`
[^95]: `fixtures/faults/orphan.flag.json`
[^96]: `docs/tasks/R3.md`
[^97]: `docs/research/positioning.md`
[^98]: `docs/research/positioning.md`
[^99]: <https://arxiv.org/abs/2610.22959>
[^100]: `docs/research/positioning.md`
[^101]: <https://arxiv.org/abs/2610.22959>
[^102]: `research/results/h1-redteam.json`
[^103]: `packages/bench/src/redteam/overlap.ts`
[^104]: `research/results/h3-lint-nli.json`
[^105]: `make h3-lint-nli`
[^106]: `specs/commit.qnt`
[^107]: `packages/core/src/plane/commit.ts`
[^108]: `packages/core/test/model/trace-replay.test.ts`
[^109]: `specs/replay.qnt`
[^110]: `packages/core/test/model/trace-replay.test.ts`
[^111]: `packages/core/src/plane/commit.ts`
[^112]: `research/results/h3-fault-injection.json`
[^113]: `packages/core/src/log/chain.ts`

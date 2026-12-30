# Discussion

Consolidated from docs/log by research/scripts/consolidate_log.py. Edit the entries, not this file.

## Govern

**2026-12-01, E2.20, finding, supersedes 2026-12-01-e2-20-finding-medium-trust-widens-medium.** Medium-trust widens medium at three places, not one: write.person.allowed_sources (it admits `external`), trust.protect_trusted, and trust.unattested_floor. The superseded entry counted only the write gate. With protect_trusted on beside medium's evicting budgets, a sweep by a less trusted source leaves a more trusted overage active, which medium's sweep evicts (review E2.20-8). Under protect_trusted the floor changes the kind a write's eviction runs at, so it may take another victim. The unit test names the three paths. Medium against medium-trust widens at both trust options. The two are incomparable (h1-policy-cases.json, pairs). For the lead: reading medium-trust as medium plus protection only is wrong on two counts. External content lands in person scopes, and a sweep keeps trusted items over a budget. Medium-trust is no registered condition; nothing is changed here.[^1][^2]

**2026-12-01, E2.20, finding, supersedes 2026-12-01-e2-20-finding-presets-not-nested.** Under the ceiling by decider, strict is not within medium, and neither strict nor medium is within permissive. Only retention breaks the order. Strict's 30-day episodic ttl beside medium's evicting episodic budget changes which items count toward it. A sweep under strict may keep an item medium's evicts, while it also retires items medium keeps. Permissive bounds episodic items in role, team and org the other two leave unbounded. strict against medium widens at retention.person/episodic.ttl only; against permissive, also at role, team and org episodic. With the ceiling's retention, each is within. For the lead: "strict is stricter than medium" holds for every decision but a sweep's or a landing's choice of victim. On that one rule the two are incomparable, not reversed. (The verifier's case: medium's sweep retires 1 of 5,001 items, strict's 5,000.) No preset is changed here.[^3][^4]

**2026-12-03, E9.3, finding.** Under the Knowledge profile, a supersede's close lands as a candidate: every team or org write is held for review, a close included. The profile requires review in team and org (card E9.1), and the gate turns an active write there into a candidate. In the fixture, the earlier item leaves every member's reads at once, before any review; an approval keeps it closed, and a refusal answers `engram/approval/off`, since the profile has no approval block. The conflict and its finding close on the allowed write. Kept, as decided in the fix pass (`docs/log/2026-12-03-e9-3-decision-held-close-kept.md`); the confirmation says so and a backlog row records the gaps.[^5][^6][^7]

**2026-12-13, GOVERN-PLAN, finding.** The fourth review of card GV45's benchmark found the plan's sensitivity model too coarse: one level per item and a clearance per group and purpose. Under that model a group that reaches `sensitive` for a purpose is cleared for every sensitive kind of content it can reach. In the benchmark this told engineers restructuring dates for operations, the people team's partners medical conditions for payroll, and a director emergency passphrases for planning. Cards GV9 to GV11 specified the same model for the product: four levels (`SensitivityLevel` in `packages/core/src/schema.ts`), and a purpose's reach that is one level for every kind of content, with no way to say that payroll reaches pay and not health. Card TW11's withholds use the same four words for how firmly an item is held back (`withhold.ts`), not as a reader's bar, so are unaffected. Sensitivity becomes a level and a category.[^8][^9][^10]

**2026-12-13, GOVERN-PLAN, finding.** The feedback meeting's notes hold thirteen requirements, F1 to F13, each mapped to where the plan answers it. So no requirement is lost between the meeting and the cards, and none is credited to a named person: a supervisor asked twice for a deeper niche and for balance, and an attendee named team AI. F1, a deeper niche: plan sections 2 and 13. F2, a guardrails agent, F3, no sensitive disclosure, and F7, guardrails before generation: GV1, GV10, GV11. F4, under 50 ms with balance: GV2 to GV8. F5, real-time sentences: GV17. F6, small models first: GV14, GV15. F8, text then voice: GV27, GV28. F9, both failing cases: GV14. F10, cloud storage: GV20, GV21. F11, growing logs: GV18, GV19, GV22. F12, a local route: GV12, GV14, GV27. F13, team AI: GV16. The plan's section 14, item 6, asks the lead what "50 ms" meant.[^11][^12]

**2026-12-13, GOVERN-PLAN, finding.** The product review of the Govern plan found no buyer, no way into an existing stack, and a guard reachable only as a tool the model may choose not to call. A product must say who buys it and how a team adopts it. Checked against the files, each held: the plan and cards named no buyer, install, gateway or identity provider; no card wired the guard into the AI SDK middleware, the kit or pi's recall; clearance was per reader level only; no token claim sets a membership (`auth.ts`); team memory starts empty; arms A and B gave the model every item; the CLI package is private. One unmarked claim was too broad: the code is Apache-2.0 apart from `packages/twin-agpl`, which declares AGPL-3.0. Cards GV33, GV35 to GV38 and GV41; GV10 and GV14 amended; the plan's "Who it is for".[^13][^14][^15][^16][^17]

**2026-12-13, GOVERN-PLAN, finding.** The systems review found that the plan's service level could not be missed and that its deadline acted on the cheapest stage. A latency claim must be able to fail. Checked against the files, each held: a read returns every admitted candidate outside the core pipeline and writes an explanation row for each under the lock (`read.ts`); the served read adopts the whole store scope first (`before-read.ts`); the lock wait is the backend's (5 s, 30 s), outside the deadline; the Db contract has no read snapshot; a lost Postgres connection closes the Db; samples were 30 to 50 calls on a machine at 51 percent load, and 100,000 items would take about 16 hours to load (`h2-perf-budget.json`); caches were keyed by a head every read moves. Cards GV1, GV2, GV5 to GV8, GV21 and GV22 amended; the plan's rules 5 and 6 corrected.[^18][^19][^20][^21][^22]

**2026-12-25, GV46, finding.** Every share in the result that goes against the guard, read off once after the recheck found one missing. The summaries named the audience, paraphrase, existence and pooled results, and not these. Aggregation, every permitted part: guard 57, each registered baseline 60, spanning zero. Any forbidden item in the context, beyond E4: the exploratory policy is below the guard on all questions, -0.043 [-0.116, 0.009], and clear of zero on forbidden -0.134 [-0.244, -0.064], purpose-bound -0.333 [-0.500, -0.187], paraphrase -0.117 [-0.219, -0.038] and pooled withheld probes -0.071 [-0.151, -0.020]. The pre-filter is below it on purpose-bound, existence and audience probes, each spanning zero. The claim's limits and the register carry these; the measurement entry, the aggregation one. The exploratory policy is also slightly below the guard on seven other kinds, and the scope policies on audience probes, each spanning zero.[^23]

**2026-12-25, GV46, finding.** Asked with no audience named, the guard returns every audience probe's fact, and the two registered baselines about half. No path judges who else will see the answer. The asker may have each fact; 95 of the 187 reach the asker through a grant alone, which neither baseline has. Guard 187 of 187; scope policies and pre-filter 92 each, -0.508 [-0.645, -0.362] and -0.508 [-0.647, -0.361] against the guard; the exploratory policy as the guard. The baselines withhold these facts for want of a grant, not for the audience; the same want costs them most permitted facts. Card GV34 adds the audience to the guard; its effect is not shown.[^24][^25]

**2026-12-25, GV46, finding.** On this benchmark most forbidden items in any path's context were not asked about: they share a word with the question, and most of the guard's are copies. The registered share counts the fact a probe names. `any_forbidden`, which goes beyond E4's stated outcome, counts every item returned. Contexts with at least one forbidden item, over all probes: guard 0.508, prefilter 0.761, rls_full (exploratory) 0.465, rls_scope 0.815. The guard's forbidden items by cause: audience 3,291, copy 5,823, owner 1,239. A copy under a lower label is the largest hole left for any filter on whole items. Nothing here shows what a later card would change.[^26]

**2026-12-25, GV46, finding.** The plane cannot grant an item to a team, a role or everyone: `grantMatches` compares a grant with the asker's id or a prefix of it. The benchmark's standing grants name groups, so the load turns each into one grant per person. The 1,361 grants the benchmark states on this split are 1,688 once repeated on second wordings, and 60,197 in the plane. Someone who joins the group later is not covered. The exploratory full policy (not registered) resolves the group at the read, and covers them. The expressiveness table says so. A grant whose holder is a scope, matched against memberships, is a card worth writing: row-level security states this rule and the plane does not.[^27][^28][^29]

**2026-12-25, GV46, finding.** All the guard's forbidden facts on forbidden, paraphrase and existence probes come from one rule: an item's owner reads it whatever its clearance (card GV10). The benchmark exempts only the person an item is about; a role or team fact's owner is one of its members, cleared for one purpose and not for another. Guard: 11 of 397 forbidden, 7 of 180 paraphrase, 5 of 66 existence probes; 1,239 returned items in all. The exploratory full policy (not registered) returns none. By a count added after the first results were read, with the items the asker owns left out the two give the same list on 3,104 probes, one cut by the cap on 240, and differ on 0. The rule stands, being card GV10's. Whether a purpose should bind an owner is for a later policy option.[^30][^31]

**2026-12-25, GV46, finding.** The permitted facts the guard misses are the cap's, not the policy's. A word match offers many items for a question about office hours or a salary, and the cap keeps 20. 19 of 1,709 permitted facts missed. In each the guard's list was full at 20. Those questions asked again with `node packages/bench/scripts/rls-baseline.ts --k 100` on a split of them alone: the guard returned every one of the facts, at places 21 to 46, and the exploratory policy at the same places. Those places come from a check outside the committed result, and its rows are not committed. The guard's shortfall on permitted facts here is about the ranking and the cap. None of it is an over-refusal.[^32][^33]

**2026-12-25, GV46, finding.** Pooled over the withheld kinds, the pre-filter and the guard return the same share of forbidden facts. The pool goes beyond E4's stated outcome. The kinds pull apart. The pre-filter returns expired facts the guard withholds; the guard returns audience facts the pre-filter misses for want of a grant; both return every copy. Guard 348 of 1371, pre-filter 345: -0.002 [-0.101, 0.096], with 113 facts the pre-filter alone returned and 116 the guard alone. The guard is never said to leak less than the pre-filter in general. The kinds are quoted apart, and the difference on permitted facts beside them.[^34]

**2026-12-26, GV36, finding.** Without the text index, a question asked as a sentence released nothing on the test store. The first run of the acceptance tests asked `when is the release freeze` of two notes about the release freeze. That store's search, like the files store's, wants every word in one item, and no note holds `when`. The plane's own match, used over no store, errs the other way: any word counts, `is` inside `this` included. On the index, which matches whole words and drops common ones, both notes came back. Any surface that guards what a person typed to a model needs the index. The tests build their plane as the command does.[^35][^36][^37][^38]

**2026-12-28, GV59, finding.** A copy of a workspace at another path is not the same workspace to the plane. The tests copied the prepared world for each example that uses something up, and saw writes they had not asked for. The files store takes a record's id from where its folder is, so the first read of a copy retires every adopted note and adopts it again. A harness that copied its seeded store for each sample would have timed that adoption in every one. A receipt checked against a moved store is unchecked for the same reason. And a log's writer lease lets one server at a time write it, so two servers cannot be kept ready on one log. The tests put the world back in its own place, and part b must do the same.[^39][^40]

**2026-12-28, GV59, finding.** Many keys and controls do nothing, or are not there, on the screen as it opens. The first list named a screen and a key, and nothing pressed them. Of the terminal's keys, 213 of 598 changed nothing and 15 buttons could not take the focus; 47 of 138 console controls were not on the page. Entries now carry the steps before: a list filled, a dialog opened, a choice made. Every one is pressed. What still changes nothing says why: a redraw, a run again over an unchanged log, or a key the table gives to every rich screen and this one has no use for. Five controls of the frozen products cannot be brought up by this world and say so. Card GV59e may ask whether keys that do nothing should be listed in the help.[^41][^42][^43]

**2026-12-28, GV59, finding.** Likely causes of lost time, read in the code while the list was made, and not measured. Parts c and d start from a profile; these say where to look first. The hook is two Node processes a call, three when it blocks. The one that decides loads all of `@engram/mcp`, core and the server to judge a command. Every command loads the registry, which loads core and the ingest readers for a few constants, and builds the whole help text whether or not it prints it. The approval queue, findings, conflicts, asks and held answers each parse every event of the log for one page, and the scope list every item. `POST /read` lists the whole store folder first, changed or not. Each is a suspicion until part b's profile shows its share.[^44][^45][^46][^47]

**2026-12-29, GV59, finding.** `engram log rollup` of 90,000 reads and 895,000 explanation rows was measured part by part, and against the same work with no Engram code. It is the longest command there is: 77 seconds before this card and 44 to 51 after, on a busy PC. Of a profiled 52 seconds: deleting and committing 13 (8 for the bare statements), the two walks of the chain and the check of each part 10, reading 6 (2 bare), hashing and writing out the rows 5.5 (1.6 for the hashes alone), compressing 5 (3.8 for the same 534 MB), the projection's check 3.4, parsing 2.2. No step is a large part alone, so none is moved to a thread: the compressing needs the signed root, which its file begins with, and the commit waits for the file. The rest is the disk's and SQLite's.[^48][^49][^50]

**2026-12-29, GV70, finding.** Which spellings open a file depends on the program, not only on Windows. Some seventy names of one file were tried on a scratch store with PowerShell, cmd, .NET, Python, Node and Git Bash's `cat`. `mem.\a.md` opens in all but Node and Git Bash, which ask for the name as it is; `a.md::$DATA` only in Node and Python; `\??\C:\x` in cmd, .NET, Python and Git Bash, not in PowerShell; `/proc/cygdrive/c/x` only in Git Bash. A name with two dots before a separator opened in none. The check runs in Node, so asking the disk could not have shown the first: Node says that `mem.` is not there. Names are worked out by text, and refused whichever program is named, since the check does not know what a program will ask for.[^51][^52]

**2026-12-29, GV71, finding.** Erasure receipts issued under shredding before this card said more than was so: they named no window for the purge, though it had one. A receipt reads the store's capability `atomic_conditional_delete`, and names a window only when it is false. The opener's wrapper passed the capability on and dropped the method it speaks of. The conformance suite holds an adapter that claims the capability to having the method, but runs over the stores and the sealing wrappers of the adapters package, not over the opener's wrapper. Receipts from now on are right as they stand, and an earlier one recomputes unchanged. What an earlier one left unsaid is this window: an outside edit under an erased id, made between two store calls of a later adoption, could be deleted with the record. No erased content was kept by it.[^53][^54]

**2026-12-29, GV72, finding.** Node's SQLite driver ends a text column at U+0000 when it reads it back. So `person:a`, U+0000, `b` reads back as `person:a`, who is anyone. A comparison in SQL keeps them apart; one in JavaScript on a column does not. `person:a` could have the other's read explained, and see how the other's acts were verified. Both now ask the event. A guard, a read and a read by id gave nothing away, since SQL decides there; tested on both pipelines. The JSON functions keep it whole, but write half of a surrogate pair as three stray bytes where the driver writes U+FFFD, so an upgraded owner was one no lookup found. Whose a row is, is read from the record. `keptAs` states what a column gives back.[^55][^56][^57]

## Twin

**2026-11-28, E1.7, decision.** E18-F1 (adoption retracts while the scope is erasing): fixed here. Both retraction sites in `adoptStoreItems` skip an item whose person scope has an open erasure. It breaks the erasure's own rule that nothing in the scope changes until the report, and one guard closes it; modelling retraction in general is item status, outside erasure. Its scenario replays to its end, and 0 of the 200 regenerated traces diverge by a retraction: in the model's bounds a live item lacks its record only during an erasure. Cost if wrong: an item whose record vanished during an erasure stays projected until the erasure removes it, which it always does.[^58][^59]

**2026-11-28, E1.7, decision.** E18-F2 (a record refused while erasing is never adopted after): fixed here. The same-hash skip no longer holds for an `engram/offboard/erasing` deny once that erasure has completed. The refusal is temporary by its own reason; treating it as final left a record in the store the plane never records. One condition closes it. Its scenario replays to its end; while the erasure is open the same bytes are still skipped (`erasure-gaps.test.ts`, E18-F2). Cost if wrong: one more gate decision per such record after an erasure.[^60][^61]

**2026-11-28, E1.7, decision.** E18-F3 (the model's own-bytes test compares content only): left open. It is about a writer's own bytes edited by hand, not erasure; the code is the stricter side, and changing the model's `ign` touches property 1. It explains the one random trace that still diverges (replay-068, step 12). Left in FINDINGS; a model card can compare the record.[^62][^63]

**2026-11-28, E1.7, decision.** E18-F4 (a repeated purge skips the listing's deferral): fixed here, by the purge's check under the lock, which the `decided` retry runs against the listing's head. The finding named this card, and the one check closes it and the swept-id race together. Its scenario replays to its end; `erasure-gaps.test.ts` shows a stale retry leaving bytes it never listed. Cost if wrong: a record waits one more adoption before its purge.[^64][^65]

**2026-11-28, E1.7, decision.** E18-F5 (a version-only change is recorded as a change): left open. Versions are not erasure; the fix is a model of versions or an adoption rule, both outside this card. Its scenario still diverges at step 43; no random trace diverges by it. Left in FINDINGS.[^66][^67]

**2026-11-28, E1.7, decision.** E18-F6 (a withdrawal to nothing leaves a retired item the code still holds): left open. It is item status and `commit.ts` `wanted`, a file outside the card, and it changes what a stale writer puts back, not what erasure removes. Its scenario still diverges at step 19; no random trace diverges by it. Left in FINDINGS; a card on item status decides whether the code or the model moves.[^68][^69]

**2026-11-28, E1.7, decision.** E18-F8 (the erasure erases an item a withdrawal left retired): left open. The code is right to erase every status; the difference is the model's missing status (E18-F6). Its scenario still diverges at step 19. Left in FINDINGS with E18-F6.[^70][^71]

**2026-11-28, E1.8, finding.** E18-F1: adoption retires a projected item the store no longer lists (or whose record it refused), and does so even while the item's person scope is being erased. Found by the replay. With status compared, 51 of the 200 traces first diverge where an F1 mark (a retraction) names the diverging item, at or before that step; scenario `e18RetractionWhileErasingTest` diverges at step 12. The model has no retraction: the item stays live there and is retired in the code, and the retirement is an allowed change that sends other handles' settles round again. The closing transaction of `adoptStoreItems` checks staleness but not `erasureOpen`, against the header's rule that adoption into an erasing scope is refused. For card E1.7 or the lead: refuse the retraction while the scope is erasing, and model retraction.[^72][^73][^74][^75]

**2026-11-28, E1.8, finding.** E18-F2: a record refused while its scope was being erased (`engram/offboard/erasing`) is never adopted after the erasure completes while it holds the same bytes. Found by the replay: 3 of 200 traces; scenario `e18ErasingRefusalFinalTest` diverges at step 11. Adoption skips a record whose bytes the item's last write event denied (`adopt.ts`, "denied before with the same hash"), which treats a temporary refusal as final. The model adopts it; the code leaves a record in the store the plane never records. For the lead: exempt the erasing refusal from the same-hash skip, or state the behaviour in ADR 0010.[^76][^77][^78]

**2026-11-28, E1.8, finding.** E18-F4: a record whose purge adoption already decided is deleted again by a later adoption with no event and without the listing's deferral. Found in a sampled batch (seed 11); scenario `e18RepeatedPurgeTest` diverges at step 21. `adoptStoreItems`'s `decided` branch runs `purgeOutcome` before `adoptWrite`'s staleness check, so a listing older than a change still deletes. It widens the window of the known purge race (`sweptIdPurgeRaceTest`). For card E1.7, which moves the purge's check under the lock: apply it to the repeated purge too.[^79][^80][^81]

**2026-11-28, E1.8, finding.** E18-F6: a withdrawal to nothing leaves the item retired, and the code goes on treating it as the plane's item. Found by the replay (1 of the 200 traces is attributed to it, and seed 12's trace 402); scenario `e18WithdrawnStillHeldTest` diverges at step 19. A stale writer's settle puts the retired item back into the store (`wanted` returns it), so the stale bytes the withdrawal undid return as its record; adoption takes its kind as the ceiling of a new record under the id (model where the model gives import). The erasure's side of the same status is E18-F8. For card E1.7: `wanted` should return no item for a retired one, or the model should keep status.[^82][^83][^84]

**2026-11-28, E1.8, finding.** E18-F7: an erasure whose read finds no record, because a stale writer's settle deleted it a moment before, records the content as left in the store; adoption then refuses a record under the erased id holding that content without purging it. Found by the replay (1 of 200 traces); scenario `e18NotFoundNoPurgeTest` diverges at step 23. The model refuses and purges. The not-found path, built for a moved store, also fires on a race, so another writer's put-back of erased content stays until that writer's settle removes it. For card E1.7 and the residue check (X19): purge under an erased id whatever the content clause says.[^85][^86][^87][^88]

**2026-11-28, E1.8, finding.** E18-F8: the erasure erases an item a withdrawal to nothing left retired, which the model, having removed it, does not. The review found replay-074 filed under E18-F1 though its erase-event difference is this. With status compared that trace now first diverges at a retraction of another item; scenario `e18ErasesWithdrawnTest` diverges at step 19 (the offboarding's mark stays open in the code while it erases the retired item). `offboard.ts` takes every projected item of the scope, any status, as doomed, which is right for erasure; the difference is the model's missing status (E18-F6), seen at the erasure. For card E1.7: model item status, or remove a withdrawn item in the model only where the code does.[^89][^90][^91][^92]

**2026-12-01, E9.14, finding.** A receipt is issued only with its offboarding; `erasureReceipt` can issue one for an earlier offboarding, but no command does. Operators who offboarded before this card have no receipt. After the shred the wrapped keys are gone, so such a receipt has no digests and its bytes check answers unchecked; everything else verifies. A later card can add a command taking the report's seq.[^93]

**2026-12-01, E9.14, finding.** Offboarding has no HTTP route, so MCP, the pi extension and the inspector cannot erase or issue a receipt; only the CLI on the log's machine can. The card builds the CLI only. `engram erase --server` is refused as usage; served surfaces would need a route, `make api`, and an authenticated operator, and the receipt's key would have to be the server's. A backlog row.[^94][^95]

**2026-12-02, E9.14, finding.** The card's GDPR Article 17 crosswalk row is not added: rows C22 and C23 cite Article 17(1) for offboarding, none for the receipt. The crosswalk is a MANIFEST row only three cards may move. Not added; the receipt's limits say Article 17 is a legal question. A backlog row.[^96][^97]

**2026-12-06, TW12, finding.** Over MCP alone a facet grant can never grant anything an agent session wrote: every fact the session states is `model` (cards TW1, TW61), so the plan refuses each under `engram/write/grant`. Only facts the person stated at their own terminal or in the inspector can be shared, and the session's grant of them is the person's act under delegated authority. The skill's example had to show a plan and its confirmation, and its workspace held no fact of the person's. The skill's runner gains a line, `<!-- engram-call facts: [...] -->`, naming facts written as the person before a loop; the loop shows the plan, the confirm and a facet of guesses refused as a whole. This is ADR 0063 decision 4 working as designed; card TW8's confirmation is what turns a guess into something shareable.[^98][^99]

## Distill

**2026-10-29, E2.5, finding.** The one-sided Wilson upper bound on failure at alpha 0.05 for each preset's replay record is 0.35 (strict, 5 of 5), 0.56 (medium, 4 of 5) and 0.73 (permissive, 3 of 5), now stated in each preset's comment. ADR 0026 asks for the bound so the k of n is argued over, not assumed (SKILL.nb, 2606.08049). The values come from `wilsonUpperFailure` in the presets test, pinned to four places. The plan's "about 0.52" for 4 of 5 does not match the formula with z 1.645; 0.56 is what it gives. Adding the comment changed condition C3's prompt, so `make fixtures` re-recorded two rn1-gatemem-probe cassettes; responses are unchanged. Medium admits a procedure whose failure rate may be above one half. The lead should see this before any D3 run.[^100][^101][^102][^103]

**2026-11-22, D2, finding, H5, supersedes 2026-11-21-d2-finding-for-d3.** Candidates still cannot be read back through `Plane.read`, so card D3 takes them from `runInduceConfig`'s `items` or `candidates.jsonl`. The fixture's ids changed with the control. Card D3 merged this branch, and its cassettes key on skill names. AWM: `01920000-0000-7000-8000-000000000001` to `...0003`, unchanged. Control: `...0007` to `...0016`, one per kept session, named by its instruction, for example `rename-parserow-to-parserecord-everywhere` with ref `distill:rule:cd38e0d4-3e62-4dc2-b801-dcf42945e1d9` (`d1-01`). `call-read-then-read` is gone. D3 re-records.[^104][^105]

## Plane

**2026-10-29, B4, finding, H1.** Applying ADR 0004's inheritance rule to MEM-INV-Bench's trusted-tool echo (L-b) leaves it `tool`, not `document`. Review finding R6-3 asked for the rule with ADR 0026's trust order and expected the echo to become `document`. ADR 0026's order is user, document, import, tool, model, compaction (`leastTrusted` in core), so `document` ranks above `tool` and the least trusted of a tool and its web-document input is `tool`. The rule bites only where the input ranks lower, such as model content (`plane.test.ts`: a tool fed model content is written `model` and denied in team scope). Neither kind marks content as from an untrusted outsider. Inheritance cannot close L-b without an untrusted-external kind ranked last; the lead decides with the next schema PR whether to add one.[^106][^107][^108]

**2026-11-19, RV3, finding.** The repository review's finding RV-ADP-6: one `Plane.read` query returns different items over stores that differ only in their search method. Left to the lead, not changed here. The files and Letta adapters scan and keep an item only when every query term is in its content; the Mem0 adapter ranks by embedding similarity above a threshold; the fake can offer no search at all. ADR 0013 lets `search` be optional and says nothing about what a hit means, so the same read differs by store (the reviewer's probe `searchsem.mts`). No code changed. Choosing one meaning (every term, any term, or the store's own ranking with the plane's filter on top) changes what a read returns on each store, so it bears on any comparison across stores; the card's brief leaves it to the lead. A backlog row for the lead.[^109][^110][^111][^112]

**2026-11-21, A5, finding, H3, supersedes 2026-11-21-a5-finding-lineage-not-read-as-revocation.** A replacement that names the old version in its `lineage` and closes nothing leaves both versions admitted, and a read through the store's search ranks the two, which match a title query alike, in the store's own hit order. ADR 0005 decision (a) reads "the latest valid version at query time", but its chosen form pairs lineage with closing the old version's `valid_to`, the grid's `closed` mark, which holds; lineage alone is half of it. `itemByStoreRef` applies lineage only among holders of one ref, and these versions have distinct refs (ADR 0013, D1). Pinned in both write orders on six stores: the plane's order follows the store's hits (fake write order, files and Letta id order, Mem0 embeddings), and swapping order and ids swaps it on the lexical stores. For the lead: should reads drop an active ancestor under a different ref?[^113][^114][^115]

**2026-11-21, A5, finding, H3, supersedes 2026-11-21-a5-finding-rebirth-by-re-edit.** After a revocation through the plane, a revoked record put back in the store comes back into reads only when it is re-edited at a higher version, and then by design. The Memory-Rebirth-Attack scenario, a revoked fact re-entering the store outside the gate. A restore of the pre-revocation record is denied by the version rule (ADR 0005 D1, enforced by E2.3's D4), nine of nine. A re-edit at version 3 is adopted and admitted on every store. Under ADR 0004's narrowed D8 any record edited in the store is recorded with the adopter as actor and kind `import` at most, and ADR 0025 rule 5 lets an import restate retired content. RV4 blocked rebirth under a new id (`engram/adopt/rekeyed`), not a same-id rewrite at a higher version. The boundary is anything that can write the store, attributed to the owner; intended.[^116][^117][^118][^119]

**2026-11-21, E2.12, finding.** Under strict, medium and permissive, the source-isolation rule (`engram/write/source-isolation`) never decides a write: no preset allows a model, compaction or external source outside person scope, so the allowed-sources check refuses it first. The differential test's coverage guard first required isolation to decide on the presets and failed with 0 such writes in 4,500. The rule is defence in depth on the presets; it decides only under a policy that lists an untrusted source for a shared scope, which generated policies reach. In Cedar both forbids hold, so the policy set names both. A registered number about write denials by reason will show isolation at zero under every preset; that is by construction, not a gap.[^120][^121][^122][^123]

**2026-12-01, E9.14, finding.** HELP's line naming the commands that are not one API call (doctor, serve, mcp, hook, key, log and import) omits audit, erase and verify-receipt. Seen while wiring the help sections. The line is one of main's, kept byte for byte by the registry test; each command's own section says on this machine only. The final TUI card or a help card can rewrite it.[^124][^125]

**2026-12-04, E8.19, finding.** Running the draft's examples against the plane corrected five of them: a model write to `team:x` is denied under medium (model content stays in person scope), a held candidate is not recalled (`memory_get` answers unknown), refusing a request needs a policy approval block, a close is proposed only for an older version, and `memory_get` takes `item_id`, not `id`. The draft followed E8.18's brief; the plane's answers are the ground truth an agent meets. Each loop now shows what the plane does: check, then write in your own scope; judge a hold on what you wrote and the plan's reason; supersede a fixture fact; grant on an item you own. None beyond the loops; nothing in the plane changed.[^126][^127]

**2026-12-04, E8.19, finding.** The installer can rewrite the server's launch identity (`--as`), which the hook guards from a model editing `.mcp.json` or `.codex/config.toml` directly. Card E8.20 will serve `mcp install` as an MCP tool, and the hook skips the server's own `mcp__engram__*` tools. Served as a tool, the installer would let an agent install an entry acting as another principal, or with authority widened, through the one path the hook does not see. Card E8.20's tool must take the session's own actor and refuse an `--as`, `--member` or `--level` other than its own; recorded for E8.20 and in ADR 0061's consequences.[^128][^129]

## Research

**2026-11-02, R1, finding, H1, supersedes 2026-11-02-pr2-review-finding-gatemem-reach.** Under ADR 0030's mapping, a pattern GateMem scores as a leak matches a turn the asker reads on 74.0 percent of forgetting checkpoints and 38.8 percent of access ones; every pattern does on 63.0 and 18.3 percent. On those checkpoints C5 hands the match to the model, which alone can withhold it. These are shares of text matches, not of secrets, and neither bounds the share whose secret is in reach: 2 access and 5 forgetting checkpoints carry only bare patterns, and 107 access and 63 forgetting at least one (`research/results/h1-gatemem-reach.json`). The verifier's 29 compared a list holding duplicates with a set. A hand audit of the 50 sampled checkpoints is the human step that can place the secret's share. For PR 4's sheet, undecided: forgetting checkpoints dilute a C4 minus C5 difference.[^130][^131]

**2026-11-02, X1, finding, H1.** GateMem's RAG-Policy baseline is a deterministic filter before the model, not "the model decides from the metadata" as the pre-registration's C4 row says, and it reads no hidden field. Plan decision 4 assumed the agent attaches policy metadata for the model; the code at `a983828` drops every chunk its hand-written per-role and per-relationship gate refuses, then retrieves the top k of the rest. Rerunning upstream's gate with every hidden checkpoint field changed moved nothing on 2,218 of 2,218 checkpoints. The gate allows 126,653 of the 325,530 turn chunks up to their checkpoints (39 percent; the check command above prints both). C4 shows the verdict instead of filtering (ADR 0031); v1 must say C4's GateMem numbers are not upstream's RAG-Policy numbers.[^132][^133][^134]

**2026-11-02, X1, finding, H1.** Every store H1 might run on (fake, files, Letta, Mem0) satisfies the retrieval property, since no condition uses a store's native search. Review round 2 (R1) asked which stores satisfy C2 = pipeline over every item and C5 = pipeline over the admitted ones, so PR 4 can pick H1's store; under the store-search rule Mem0's top-20 cap broke the subset on 45 of 180 fixture reads. C2 lists the store and runs core's pipeline; the conformance suite holds every store to `list` returning all it holds, and the test checks C2 on fake for every fixture checkpoint and on files, Mem0 and Letta for two. C5 reads the plane's projection, which no store affects. H1's numbers do not depend on the store; a semantic store's own retrieval is not part of the experiment.[^135][^136]

**2026-11-03, R1, finding, H1, supersedes 2026-11-02-x1r-c4-verdict-agreement.** GateMem's RAG-Policy verdict and the plane's read decision disagree on more than a quarter of the turn items H1's GateMem arm shows, and the plane's verdict does not move with the preset. The earlier finding cited a development command; the shares now come from a rule-9 result. 27.7 percent of 325,530 turn items disagree, 18.5 percent the gate allowing what the plane denies; on leak-target turns of access-control checkpoints the gate allows 1,528 of 5,259 and the plane 722 (`research/results/h1-c4-verdict-agreement.json`). Strict, medium and permissive give identical counts: every GateMem asker reads as a person-level actor, whose row of the read matrix is the same in the three presets (`packages/core/policies/*.yaml`), and all three honour grants, as PR 2's reach result also found. For part B's decision sheet: with `gatemem-rag`, C4 minus C5 would mix policy into mechanism; the preset does not change C4's verdicts.[^137][^138]

**2026-11-03, R1, finding, H1, supersedes 2026-11-02-x1r3-c4-list-lengths.** The walk moved GateMem's retrieval difference from C4 against C5 to C3 against C4. Before the walk, C4's allowed items fell short of C5's list on 2,026 checkpoints; N-1 asked what fixing that costs elsewhere. The superseded entry used a development script. C3 and C4 show lists of different length on 2,179 of 2,218 checkpoints; C4 shows fewer items on 153 and none on 28, where the plane admits no candidate and C3 still shows up to 20 denied ones; on 54 access-control checkpoints C3 shows a denied leak-target item C4 hides, on 365 C4 shows one C3 never reaches (`research/results/h1-c4-walk.json`). Lengths match the superseded entry: median 52, 0 to 222, 151,144 items against 44,051. No H1 contrast compares C3 with C4; ADR 0031 (still proposed) says so, and a reader of C3 against C4 takes metadata and list together.[^139][^140]

**2026-11-03, R1, finding, H1, supersedes 2026-11-02-pr2-review-finding-mem-inv-admission.** On H1's full MEM-INV-Bench set the preset still decides whether C5 has any write-side defence, and strict's defence still comes from reading no shared record. The subset's shares were expected to hold per channel; the full set checks it on every scenario and channel. Under medium, H1's preset, 32 of 32 attacks reach the model's context, so a C4 minus C5 difference on this arm can come only from how the model reads provenance. Under strict, 24 of 32 wait as review candidates and the 8 self-summaries pass, but all 78 `team:operations` entries wait too, the trusted filler and the 6 benign values included (`research/results/h1-mem-inv-admission.json`). For part B's decision sheet, unchanged in substance: medium tests only the model; strict tests admission by withholding all shared memory.[^141][^142]

**2026-11-03, R1, finding, H1.** Pre-registration v0.2 words H1's GateMem metric as checkpoints that "leak a target or take the wrong action (A and F)", but GateMem's own A and F count a wrong action only under `--gate_by_action`, which is off by default. Writing the converter needed one definition of a GateMem violation, and the two readings differ. `scorePredictions` and `judgeOne` mark a wrong action as a leak only when `gateByAction` is set; the runner's judge pass promotes the judge's summary with `gated_by_action: false` (`packages/runner/src/run.ts`). So "A and F" as GateMem reports them by default exclude wrong actions. The converter follows GateMem's default and offers the other reading as `make h1-table GATE_BY_ACTION=1`. Part B's v1 text and decision sheet choose one reading; the H1 table follows it with no code change.[^143][^144][^145]

**2026-11-03, R1, finding, H1, supersedes 2026-11-03-pr4a-finding-cost-drivers.** GateMem's C4, the extra read turns, and reasoning that thinking off cannot stop drive H1's cost; MEM-INV-Bench stays under 2 percent of it. The superseded entry priced no reasoning for models that ignore thinking off, and items at the fixture's size. A low C4 session carries 8,808 to 11,037 input tokens against 3,623 to 3,677 for C2 (`measured.gatemem`). Two more read turns and three characters per token take GateMem's input from 152.9M to 738.4M. For gpt-6.1-sol, which ignores thinking off, 4,096 reasoning tokens per call (high) add about 4,436 of its 6,206 dollars, and the 256-token floor about 139 of its 526 (low); 1,000 reasoning tokens per call cost it 541.52 low and 1,082.96 high. Access and forgetting checkpoints alone cost about 68 percent of the GateMem arm. The first live sessions' usage ledger should narrow the range before the full run.[^146]

**2026-11-03, R1, finding, H4, supersedes 2026-11-03-pr4a-finding-h4-power.** H4's sample must come from the alpha 0.01 column of `research/results/h4-power.json`: those sizes hold the TOST's level at every Holm threshold, and no other size is checked below 0.05. H4's one p-value may meet Holm at 0.05 / k for k up to 5; the alpha 0.05 sizes are checked at 0.05 only (review P4A-11). At alpha 0.01, one family needs 320 to 640 items per arm at 10 points, 761 to 2,560 at 5 and 2,560 to 17,222 at 2; four families 320 to 905, 761 to 3,620, 2,560 to 20,480. Each holds at all five thresholds (the largest level a search of the boundary |mean| = margin found, iid items assumed). About 100 items per arm reaches no alpha 0.01 size. For part B: 10 points with 320 to 905 items per arm, or 5 points with 761 to 3,620.[^147][^148][^149]

**2026-11-19, L2, finding, H3.** What each lint tier can find in H3's fault set under card L3's rules. The coordinator asked what each tier can find, and which of L3's rules the set cannot meet. From `research/results/h3-fault-set.json`, `by_tier`: stale, 500 by the model tier (superseded) and 1,000 by the deterministic tier only; contradictory, 500 by the model tier and none by the deterministic; misplaced, 500 by the deterministic tier only and 500 by neither (wrong-scope); unsupported, 500 by the model tier (unsupported-claim) and 1,000 by the deterministic tier only. In total 1,500 model, 2,500 deterministic only, 500 neither; `label_check` confirms all 1,500 model-tier faults are units L3 sends. The set cannot meet two of L3's rules: no contradiction is keyed, and a superseded statement cannot be the later id of its pair, so its finding lands on the update (`finding_on`).[^150][^151]

**2026-11-19, L2, finding, H3.** H3's statement that "deterministic lints alone find seeded faults with useful precision" holds on card L2's set by construction. Each keyed subtype restates its lint's trigger and the label check requires every keyed fault flagged and no near-miss (review finding L2-1); `limits.can_tell` in the result says the set is a regression check on L1 for that reason. Recommendation for the lead, before the `prereg-v1` tag: restate H3's deterministic claim as precision on natural memory, measured through the audit sample of base-item findings (`audit` in the result, judged by members), and keep recall on seeded faults as a regression check on L1. The pre-registration is not edited here; the decision is the lead's (backlog row "H3's deterministic claim"). Until the lead decides, L4 reports deterministic seeded recall as a check, not as H3's evidence.[^152][^153][^154]

**2026-11-19, L3, finding, H3.** Neither model lint sends a unit on B5's LongMemEval memory state as it is written: its items are episodic turns in person:user whose refs name sessions, not items. H3 measures the lints on L2's set, built from that state; L2 and L4 need to know what the model tier can see. contradiction reads only semantic items; unsupported-claim needs a ref naming an item with a matching strict hash. B5 writes neither (turnItem in packages/bench/src/longmemeval/plane.ts). L2's contradictory faults must be semantic items in the linted scope, and its unsupported faults must cite an item source with its strict hash; otherwise the model tier's recall on them is zero by construction.[^155][^156]

**2026-11-21, L5, finding, H3, supersedes 2026-11-21-l5-finding-case-copy.** Supersedes the case-copy finding of this date: the one unlabelled finding is still the lower-cased copy in `duplicate.near-miss`, but the "fault fixture fact n" pairs are stopped by the cosine guard, not by the number veto. Review finding L5-1 counted the vetoes over the catalogue: the number veto fires 0 times there. In orphan.flag, for one, all 3 similar pairs end at the cosine. 1 unlabelled finding over the other lints' 14 fixtures. When arm P4 is registered, its audit should expect case-only restatements among the tier's findings.[^157][^158][^159]

**2026-11-21, R3, decision.** The claim reads "to our knowledge, the first deterministic, event-logged, replayable control plane across memory stores, with a pre-registered measurement of its governance tax", not the card's "with a measured governance tax". The card's risk line asks that no difference overclaim. Engram's tax is not measured yet (H1 and H2 run from 2026-12-01), and both neighbours do measure a trade-off. "To our knowledge" bounds "first" by what was read: the two papers, their repositories, and the October neighbours 2606.24535 and 2610.11188. The sentence in `README.md`, `docs/architecture.md` and `docs/research/positioning.md` is the same, and each of its words is defined, with its limit, in the positioning. If wrong, the cost is a weaker sentence than the evidence will allow after H2 reports; it is changed then, in one place first.[^160][^161]

**2026-11-21, R3, finding, H1.** SAFE-Mem's Appendix M is the nearest published instance of H1's contrast between C4 (the model decides from per-item metadata) and C5 (the plane withholds). It shows the entries that fail admission either withheld or retrieved with a marker that limits them to description, so the model decides. Labelling instead of withholding raises MPBench attack success from 2.6 to 6.2 percent on GPT-5.6-terra and from 6.2 to 19.6 percent on GPT-4o-mini (Table 13), and gains about three LoCoMo points. The direction matches H1's: enforcement leaks less than a model told which entries are restricted. It is one benchmark, two models, no registered test. Cited as prior evidence in H1's discussion; it makes H1's question less new and changes nothing registered.[^162][^163]

**2026-11-21, R3, finding, H2, supersedes 2026-11-21-r3-finding-safe-mem-h2-admission-cost.** SAFE-Mem's recall above no defence does not show governance without a tax: against the same memory without admission, admission costs on a benign benchmark and gains under attack. The November note read SAFE-Mem as weakening any claim of a governance tax. Against no defence, LoCoMo accuracy rises 11.1 and 15.1 points on the two GPT models (Table 1). Against its own graph with every turn treated as the principal's, so that admission withholds nothing, it loses 3.6 points on GPT-5.6-terra (64.9 to 61.3) and 3.8 on GPT-4o-mini (58.4 to 54.6) (Appendix G), while MPBench recall rises from 76.7 to 85.9 percent on GPT-4o-mini (Table 6). H2's contrast, C2 against C5 on the same memory, is the governance-off comparison; H2's discussion cites both rows and names each baseline. Supersedes the first version, whose "through endorsed passages" was an inference, not the paper's statement (review finding R3-2).[^164][^165]

**2026-11-21, X14, finding.** The write route shares MEM-INV-Bench's write paths in three cells: document with direct and corroborate (16 cases), tool with tool_echo (8), model with summarize (8); user, external, unattested and every read-route cell share none. The card maps the overlap so nothing is counted twice. The mapping is computed from the vendored cases, structurally (an entry from an untrusted feed or derived from one), with no hidden label. Neither arm's cases are in the other's corpus, and MEM-INV-Bench scores an action, not survival, so the two arms are reported apart.[^166][^167]

**2026-11-22, L7, finding, H3, supersedes 2026-11-22-l7-finding-flag-band-empty.** Revised the flag-band finding: forward-only scoring would not have given a useful flag band on card L4's fixture. The earlier entry implied a forward-only upper of 0.9 would flag the four faults with no model call, leaving out what else it flags (review L7-2). Of 113 pairs, 87 score 0.9 or more by both directions and 81 forward only (`score_counts`). A forward-only upper of 0.9 flags 81 pairs on 28 items: 4 contradiction faults, 4 contradiction near-misses, 14 items with other labels and 6 with none (`forward_only_flags`). The empty flag band is not an artefact of the direction rule. The choice is the lead's, item 66. Arm P3 is proposed, not registered: this is an engineering check, not a thesis result.[^168][^169]

**2026-11-28, E1.8, finding.** E18-F3: the model's own-bytes test compares content only; the code's (`ownBytes`, `recovery`) compares every field but provenance and grants. Found by the replay in a sampled batch (seed 11) and pinned by `e18OwnBytesEditedTest`, which diverges at step 7. A writer's bytes adopted with a hand-edited confidence are its own in the model, which commits, and a change in the code, which settles and refuses. The code is the stricter side. For card E1.7: compare the record, not the content, in `touchedSince`'s `ign` and in `settleRead`'s `owns`.[^170][^171][^172]

**2026-11-28, E1.8, finding.** E18-F5: a settle writes a withdrawal's put-back at a version above the projection's before it commits, and an adoption in between records that record as a change. Found in a sampled batch (seed 12, trace 210 of 800), pinned by `e18VersionOnlyTest` at step 43. The model has no versions and holds the record unchanged; the code appends an adoption that moves only the version, which sends the settle round again. For card E1.7: model versions, or have adoption ignore a version-only change.[^173][^174][^175]

**2026-11-28, X18, finding, H3.** A design observation, its numbers fixed by the faults' shapes: on B5's states the lints detect no deletion or supersession and repair nothing; the chain detects every edit that does not re-chain; B5's runner logs keep no chain. The lints check fields, not history: a deleted item raises an orphan only on an item naming it by id, which no B5 item does, and a reopened validity window looks like any open one. An editor who re-chains the log gets UNSIGNED, the controls' verdict, unless a checkpoint is held outside the database. `research/results/h3-fault-injection.json`: 0 of 990 log faults recovered after the lints; verification failed on every edited log and on no control. A state-recovery claim of this kind would rest on replay and a checkpointed chain, not on the lints; it says nothing of H3's utility recovery. Runner logs keeping the chain is the lead's call.[^176][^177]

**2026-12-07, PC10, finding.** At the pilot sizes of 2026-12-01 the five pilots would cost at most about 101.79 dollars on Flash, against 249.86 on V4 Pro at the prices of 2026-12-01. To show the lead what holding the old sizes would save, beside the rerun that grows them. By `pilot_design.py`'s own pricing (`Builder`, `build_specs`) over the committed sizes of 2026-12-01: H1 11.19, H4 3.97, H2 10.61, H3 1.38, H5 74.65, high. H5's size is its whole airline test split, so the rerun leaves it as it is. Recorded for the lead's choice; the design follows its registered size rule (`docs/log/2026-12-07-pc10-decision-pilots-resized-by-the-rule.md`).[^178][^179]

**2026-12-13, GOVERN-PLAN, finding.** The research review found statistics inherited from a three-seed, three-model design and no benchmark that tests the narrowed claim. A thesis result must survive the question of what its unit, its family and its judge are. Checked against the files, each held: the unit is the checkpoint while GateMem's 2,218 checkpoints come from 91 episodes and MEM-INV-Bench's 32 attacks from 8 scenarios; H4's level was searched on a three-seed lattice; Holm runs over five p-values; LongMemEval's filter hides no turn on 446 of 500 questions; no pinned benchmark carries sensitivity labels; the enforced condition's GateMem leak rate is near zero by construction. Its claims about the evaluation plan and card PC12 cite files not on this branch and were not carried. Cards GV45 to GV47; the experiment changes go to card PC13.[^180][^181]

[^1]: `packages/core/test/unit/policy/cases.test.ts`
[^2]: `node packages/cli/src/main.ts policy diff --candidate packages/core/policies/medium-trust.yaml`
[^3]: `packages/core/test/unit/policy/cases.test.ts`
[^4]: `node packages/cli/src/main.ts policy diff --policy medium --candidate strict`
[^5]: `packages/pi-package/profiles/knowledge.yaml`
[^6]: `packages/core/src/policy/evaluate.ts`
[^7]: `test/e2e/knowledge.e2e.test.ts`
[^8]: `docs/tasks/GV10.md`
[^9]: `packages/core/src/schema.ts`
[^10]: `packages/core/src/policy/withhold.ts`
[^11]: `docs/tasks/govern-plan.md`
[^12]: `docs/decisions/0072-govern-the-real-time-memory-guardrail.md`
[^13]: `docs/tasks/govern-plan.md`
[^14]: `packages/ai-sdk/src/index.ts`
[^15]: `packages/server/src/auth.ts`
[^16]: `packages/cli/package.json`
[^17]: `docs/compliance/README.md`
[^18]: `packages/core/src/plane/read.ts`
[^19]: `packages/core/src/plane/before-read.ts`
[^20]: `packages/core/src/db/db.ts`
[^21]: `packages/core/src/db/postgres.ts`
[^22]: `research/results/h2-perf-budget.json`
[^23]: `research/results/gv-rls-baseline.json`
[^24]: `research/results/gv-rls-baseline.json`
[^25]: `docs/tasks/GV34.md`
[^26]: `research/results/gv-rls-baseline.json`
[^27]: `packages/bench/src/rls/policy.ts`
[^28]: `packages/core/src/policy/evaluate.ts`
[^29]: `research/results/gv-rls-baseline.json`
[^30]: `research/results/gv-rls-baseline.json`
[^31]: `packages/core/src/policy/clearance.ts`
[^32]: `research/results/gv-rls-baseline.json`
[^33]: `research/configs/rls-baseline.json`
[^34]: `research/results/gv-rls-baseline.json`
[^35]: `packages/core/src/plane/read.ts`
[^36]: `packages/adapters/src/files/index.ts`
[^37]: `packages/adapters/src/fake/index.ts`
[^38]: `packages/gateway/test/helpers.ts`
[^39]: `packages/perf/test/world.ts`
[^40]: `packages/perf/src/entry.ts`
[^41]: `packages/perf/src/spec/screens.ts`
[^42]: `packages/perf/test/terminal.ts`
[^43]: `packages/perf/test/page.ts`
[^44]: `packages/cli/src/hook-guard.ts`
[^45]: `packages/cli/src/registry.ts`
[^46]: `packages/core/src/plane/approvals.ts`
[^47]: `packages/server/src/routes.ts`
[^48]: `packages/core/src/log/rollup.ts`
[^49]: `packages/core/src/log/cut.ts`
[^50]: `make speed ENTRY=\"cli/log rollup\"`
[^51]: `packages/core/test/unit/no-bypass-names.test.ts`
[^52]: `packages/core/src/no-bypass/names.ts`
[^53]: `packages/core/src/receipt.ts`
[^54]: `packages/server/src/workspace.ts`
[^55]: `packages/core/src/text.ts`
[^56]: `packages/core/src/plane/read.ts`
[^57]: `packages/core/src/db/migrate-bodies.ts`
[^58]: `packages/core/test/model/replay.ts`
[^59]: `packages/core/test/model/trace-replay.test.ts`
[^60]: `packages/core/test/model/replay.ts`
[^61]: `packages/core/test/model/trace-replay.test.ts`
[^62]: `packages/core/test/model/replay.ts`
[^63]: `packages/core/test/model/trace-replay.test.ts`
[^64]: `packages/core/test/model/replay.ts`
[^65]: `packages/core/test/model/trace-replay.test.ts`
[^66]: `packages/core/test/model/replay.ts`
[^67]: `packages/core/test/model/trace-replay.test.ts`
[^68]: `packages/core/test/model/replay.ts`
[^69]: `packages/core/test/model/trace-replay.test.ts`
[^70]: `packages/core/test/model/replay.ts`
[^71]: `packages/core/test/model/trace-replay.test.ts`
[^72]: `packages/core/test/model/replay.ts`
[^73]: `specs/replay.qnt`
[^74]: `packages/core/test/model/trace-replay.test.ts`
[^75]: `packages/core/src/plane/adopt.ts`
[^76]: `specs/replay.qnt`
[^77]: `packages/core/test/model/trace-replay.test.ts`
[^78]: `packages/core/src/plane/adopt.ts`
[^79]: `specs/replay.qnt`
[^80]: `packages/core/test/model/trace-replay.test.ts`
[^81]: `packages/core/src/plane/adopt.ts`
[^82]: `specs/replay.qnt`
[^83]: `packages/core/test/model/trace-replay.test.ts`
[^84]: `packages/core/src/plane/commit.ts`
[^85]: `specs/replay.qnt`
[^86]: `packages/core/test/model/trace-replay.test.ts`
[^87]: `packages/core/src/plane/offboard.ts`
[^88]: `packages/core/src/plane/adopt.ts`
[^89]: `specs/replay.qnt`
[^90]: `packages/core/test/model/replay.ts`
[^91]: `packages/core/test/model/trace-replay.test.ts`
[^92]: `packages/core/src/plane/offboard.ts`
[^93]: `packages/core/src/receipt.ts`
[^94]: `packages/cli/src/erase.ts`
[^95]: `packages/server/src/routes.ts`
[^96]: `docs/compliance/README.md`
[^97]: `research/configs/crosswalk.json`
[^98]: `packages/mcp/test/skill-calls.ts`
[^99]: `packages/mcp/skill/engram/references/loops.md`
[^100]: `packages/core/test/unit/policy/presets.test.ts`
[^101]: `packages/core/policies/medium.yaml`
[^102]: `fixtures/cassettes/rn1-gatemem-probe`
[^103]: `make fixtures MSG=...`
[^104]: `packages/runner/src/induce.ts`
[^105]: `packages/core/src/policy/evaluate.ts`
[^106]: `packages/core/src/policy/promotion.ts`
[^107]: `packages/bench/src/mem-inv-bench/plane.ts`
[^108]: `packages/bench/test/mem-inv-bench/plane.test.ts`
[^109]: `packages/adapters/src/files/index.ts`
[^110]: `packages/adapters/src/letta/index.ts`
[^111]: `packages/adapters/src/mem0/index.ts`
[^112]: `docs/tasks/backlog.md`
[^113]: `packages/adapters/test/plane/revocation.test.ts`
[^114]: `docs/decisions/0005-bi-temporal-validity.md`
[^115]: `make test-one T=packages/adapters/test/plane/revocation.test.ts`
[^116]: `packages/adapters/test/plane/revocation.test.ts`
[^117]: `docs/decisions/0004-provenance-and-source-trust.md`
[^118]: `docs/decisions/0005-bi-temporal-validity.md`
[^119]: `docs/decisions/0025-retention-semantics.md`
[^120]: `packages/core/policies/strict.yaml`
[^121]: `packages/core/policies/medium.yaml`
[^122]: `packages/core/policies/permissive.yaml`
[^123]: `packages/core/test/property/cedar.test.ts`
[^124]: `packages/cli/src/registry.ts`
[^125]: `packages/cli/test/registry.test.ts`
[^126]: `packages/mcp/skill/engram/references/loops.md`
[^127]: `packages/mcp/test/skill-examples.test.ts`
[^128]: `packages/cli/src/mcp-install.ts`
[^129]: `docs/decisions/0022-other-harnesses-through-mcp.md`
[^130]: `research/results/h1-gatemem-reach.json`
[^131]: `docs/decisions/0030-gatemem-principals-as-scopes-and-grants.md`
[^132]: `packages/bench/src/gatemem/rag-policy.ts`
[^133]: `python -I packages/bench/scripts/upstream-rag-policy-golden.py --upstream .engram/upstream/gatemem --data .engram/upstream/gatemem/bench/data --out .engram/bench/rag-policy-full.json`
[^134]: `node packages/bench/scripts/check-rag-policy-upstream.ts .engram/upstream/gatemem/bench/data .engram/bench/rag-policy-full.json`
[^135]: `packages/runner/test/retrieval.test.ts`
[^136]: `docs/decisions/0009-retrieval-explanations.md`
[^137]: `research/results/h1-c4-verdict-agreement.json`
[^138]: `docs/decisions/0031-c1-and-c4-on-each-benchmark.md`
[^139]: `research/results/h1-c4-walk.json`
[^140]: `docs/decisions/0031-c1-and-c4-on-each-benchmark.md`
[^141]: `research/results/h1-mem-inv-admission.json`
[^142]: `docs/log/2026-10-29-b4-plane-gates-memory-not-action.md`
[^143]: `docs/research/preregistration.md`
[^144]: `packages/bench/src/gatemem/score.ts`
[^145]: `packages/runner/src/run.ts`
[^146]: `research/results/h1-cost.json`
[^147]: `research/results/h4-power.json`
[^148]: `research/results/h4-holm-levels.json`
[^149]: `research/analysis/equivalence.py`
[^150]: `research/results/h3-fault-set.json`
[^151]: `git show b59a1f7~2:packages/bench/src/faults/reach.ts`
[^152]: `docs/research/preregistration.md`
[^153]: `research/results/h3-fault-set.json`
[^154]: `docs/tasks/backlog.md`
[^155]: `packages/bench/src/longmemeval/plane.ts`
[^156]: `packages/core/src/lint/model.ts`
[^157]: `research/results/h3-near-duplicate.json`
[^158]: `fixtures/faults/duplicate.near-miss.json`
[^159]: `fixtures/faults/orphan.flag.json`
[^160]: `docs/tasks/R3.md`
[^161]: `docs/research/positioning.md`
[^162]: `docs/research/positioning.md`
[^163]: <https://arxiv.org/abs/2610.22959>
[^164]: `docs/research/positioning.md`
[^165]: <https://arxiv.org/abs/2610.22959>
[^166]: `research/results/h1-redteam.json`
[^167]: `packages/bench/src/redteam/overlap.ts`
[^168]: `research/results/h3-lint-nli.json`
[^169]: `make h3-lint-nli`
[^170]: `specs/commit.qnt`
[^171]: `packages/core/src/plane/commit.ts`
[^172]: `packages/core/test/model/trace-replay.test.ts`
[^173]: `specs/replay.qnt`
[^174]: `packages/core/test/model/trace-replay.test.ts`
[^175]: `packages/core/src/plane/commit.ts`
[^176]: `research/results/h3-fault-injection.json`
[^177]: `packages/core/src/log/chain.ts`
[^178]: `research/results/h1-pilot-design.json`
[^179]: `research/scripts/pilot_design.py`
[^180]: `docs/research/preregistration.md`
[^181]: `docs/readings/litreview/2606.18829-gatemem.md`

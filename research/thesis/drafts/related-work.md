# Related work

Consolidated from docs/log by research/scripts/consolidate_log.py. Edit the entries, not this file.

## Twin

**2026-12-05, TW21, finding.** Card TW21 read how Khoj, WeClone, screenpipe, claude-code-log, ccusage, convoviz and chatgpt-exporter read these formats, at pinned commits, and took what makes the readers sturdier. The lead lifted the licence limit; vendor formats change without notice. Taken: a torn last line skipped, CRLF and a byte order mark tolerated (claude-code-log, ported), detection by shape (convoviz, ported), Codex's marker matching (ported), lone surrogates made U+FFFD, NUL dropped (Khoj, idea), a shortest-prompt floor (WeClone, idea), ZIP members checked by CRC-32. Not taken: WeClone's dropping of messages holding personal data (the gate's guards decide), Khoj's removal of long words and claude-code-log's rendering of unknown blocks as text (each alters or invents the person's text), screenpipe's near-duplicate test (core's normalised hash suffices). No copyleft code: Khoj and WeClone (AGPL-3.0) and screenpipe (its own licence) gave ideas only. Four rows in `docs/absorbed.md`; no notice, since nothing was copied.[^1][^2][^3][^4]

**2026-12-05, TW7, finding.** How four projects decide an update against an existing memory, reread for card TW7 (licences no object, ADR 0064). The brief asked to take what improves a proposal's reasoning inputs. Memobase (358c16bb, Apache-2.0): a model emits `- APPEND::APPEND`, `- UPDATE::<memo>` or `- ABORT::ABORT` against the current memo and rewrites it in place; ported as format and parse. Distilly (0afc45c2, MIT): append only, a confirmation ignored, a contradiction put to the user with existing value, new value and source; ported as the rule. Mem0 (2504.19413): the update step sees the nearest memories with ids and old text, and v3 drops exact duplicates by hash; taken as the proposal's `replaces` with values and the unchanged check. Honcho (AGPL): deduction tells a newer conclusion by time; taken as an idea, no text. Each decides inside the store; here every step is a gate event.[^5][^6][^7][^8][^9]

**2026-12-05, TW9, finding.** Where the interview's questions could come from, read at the commits on 2026-12-05. The brief asked for the best wording from Employee001, the literature, Honcho, Second Me and twin-me-up. Employee001's self-interview has no fixed questions: a model asks one of six topics at a time, under 30 words, at most eight, with a rule to ask for a concrete example. twin-me-up has six fixed onboarding probes after the critical decision method, each with a why; three were worded into ours. Second Me's onboarding asks no questions (identity, upload, train); Honcho has no interview. The 1,000-people paper's protocol is a two-hour life interview, not a work one. Ported loop shape and three wordings, recorded in `docs/absorbed.md`.[^10][^11][^12]

**2026-12-05, TWIN-PLAN, finding.** With licences no object and the freeze lifted, twenty-four projects were re-read to see what the old licence rule had set aside. The lead's words of 2026-12-05; the first study's verdict was made under ADR 0037's list. What flipped: most "ideas only" verdicts became ports of small parts (Graphiti's temporal helpers, Doppelganger's check digits, GBrain's answer prompt, Honcho's extraction and induction rules, omi's capture pieces); OpenClaw and Hermes Agent became integrations, Engram as their memory; a LoRA trainer and screenpipe became bounded sidecars. What did not: no engine can be the store. Honcho's peers and single messages cannot be deleted and its deletion completes with no signal; memU bypasses the gate; Supermemory and LongMemory have no per-item delete; Khoj, OpenRecall, Zep and the LLM Twin course give nothing. ADR 0065 and wave 6 of the plan.[^13][^14][^15]

**2026-12-05, TWIN-PLAN, finding.** A study of the open-source digital twin, user profile and work capture projects found none that can sit under the plane whole. The lead asked whether to integrate such repositories or build our own from the best of them. Licences and last pushes were read with `gh api` on 2026-12-05. Honcho, Khoj and WeClone are AGPL-3.0; screenpipe has moved to a commercial licence; Second Me (Apache-2.0) builds its twin by fine-tuning and was last pushed on 2025-09-30; Memobase (Apache-2.0) decides merges inside itself. Four projects have small parts worth porting: Employee001 (MIT) for facet names and an interview loop, Memobase for profile topics and a proposal format, Distilly (MIT) for its merge rule, OpenExecutive (Apache-2.0) for a voice profile checked by code and disclosure rules. ADR 0063, decision 2: build on the plane and port those four parts, each by its own card under ADR 0037.[^16]

**2026-12-05, TWIN-PLAN, finding.** A reading of thirty-nine papers of 2024 to 2026 on twins of individual people found that the usual design, a model given everything about a person and asked to speak as them, is neither faithful nor safe. The Twin plan needed to know how a twin should answer and what to measure. From the notes: a twin given a person's full answers scored 0.748 against 0.734 with no persona, and correlated with its person at r = 0.197 (2509.19088). Under privacy prompts, 13.0 to 33.4 percent of inferential leaks remained (2610.34640). An audience rule applied before context admitted 0 of 79 forbidden facts (2608.17148). ADR 0063, decisions 6 to 8: a twin is read as the asker, answers with cited evidence in a disclosed third person, relays what was recorded and declines to predict. Card TW37 proposes three measurements; none runs unregistered.[^17][^18][^19][^20]

**2026-12-05, TWIN-PLAN, finding.** A study of fourteen twin products, and of the law that bears on them, found what a twin must show and must not do. The lead asked for a Twin that is functional and impressive. The products that demonstrate well answer colleagues as the person and cite sources; none read documents a reason per decision, an erasure receipt or a person and role split at offboarding. The study's reading of the law: the AI Act's Article 50 asks that people be told they deal with an AI and that generated text be marked; consent is rarely a valid basis in employment; a regulator fined an employer for keeping a leaver's mailbox answering. Several legal texts were read from mirrors. ADR 0063, decisions 9, 13 and 14, and cards TW15, TW20, TW28 and TW33. No card states that a deployment is lawful.[^21][^22][^23]

**2026-12-08, TW15, finding.** What the review asked to log. (a) Rendered prose is plain text: only tag openers are defused, nothing is HTML-escaped, so cards TW17 and TW43 escape it when they render HTML. (b) A label mid-body (a model echoing one) survives, marked as inference; only a leading label is removed. (c) On a refusal turned from an uncited answer, `explain` on its read id shows the read returned items, unlike the other five reasons. (d) The reviewer reran the crosswalk with `--legal`: all 37 quotes stood, bytes unchanged; both licences were reread at their commits with `gh api`. Each bears on a later card or confirms this one. (c) is a residue of ADR 0068: card TW17 should answer from a read whose items it then cites, or record the refusal. Cards TW17 and TW43 inherit (a) to (c).[^24][^25][^26]

**2026-12-08, TW22, finding.** Doppelganger at `681ab52c4338216b3c943ea8eeb857772411c2ad` (MIT, read from a clone) has ten adapter modules under `ingest/adapters/`; this card ported two, Telegram's JSON and WhatsApp's text export. Step 5 ports the formats beyond Slack that the card's synthetic fixtures cover; those two need no library and fit the reader contract. Not ported: LINE, KakaoTalk, Signal, Messenger and Instagram (Meta's export), a plain text export and elicited answers. Two changes from the source: the account holder is told by id (Telegram's `from_id`, WhatsApp's display name against `--me`), not by Doppelganger's `--self-name`, and WhatsApp's zoneless times are read as UTC where Doppelganger reads them in the machine's zone. The rest wait for a card with fixtures for them.[^27][^28][^29]

**2026-12-09, TW17, finding.** GBrain's `cite-render.ts` at c880fe22 recovers citations from prose only when the structured list is missing, matches slugs case-insensitively, and only warns where the two disagree; it recovers no partial id or quoted title. The card names it as the source of citation recovery; read at the commit, with its MIT licence. Ported in our own words: the inline scan, case folding, one reading per marker and the two warnings. Recovery of a partial id (eight or more hexadecimal digits) and of a quoted title (a fact's key, then one item's words) on a single match is this card's own, as the card asks; anything ambiguous or unknown is uncited. None.[^30][^31][^32]

## Distill

**2026-11-21, D2, finding.** The specification's validator is looser than its text in three ways. It accepts Unicode lowercase letters in a name (`café` passes), where the text says a-z and 0-9. It splits a file at the first two `---` anywhere, not on lines. It does not check `allowed-tools`. Card D2 validates against the specification, not against one harness. Case `unicode-lowercase-name` passes with no error. `toSkillMd` writes ASCII names only and never puts `---` in its frontmatter, so it satisfies both readings. A stricter harness could refuse a hand-written skill that the validator accepts. Ours are not such skills.[^33][^34]

## Plane

**2026-11-21, E1.6, decision.** caura's canonicalisation lessons and Compartment's head and count anchor are taken as ideas, not ports: no absorbed.md row, cited in the file headers. Review finding E1.6-9: the card lists both as Apache-2.0 ports, but neither repository was opened at a commit; only the research report's summary was used. chain.ts and verify.ts say the timestamp, number and anchor rules come from the research report; huqan, world-model-mcp and octopus-blackboard, read at their commits, keep their rows. A later card that ports code from caura or Compartment reads them at a commit and adds the rows.[^35][^36][^37]

**2026-11-21, E2.11, decision.** dent8 and Veracium are absorbed as ideas, not ports, so `docs/absorbed.md` gains no row. ADR 0037: a port is code written with the source open and following its structure. This card was written from ADR 0040 and `docs/research/absorb/19-github-scout.md`, with neither source open. Both, and mentisdb and Mnemowall, are cited in the header of `policy/trust.ts`. If the lead wants ports, the sources are read at a commit and the register gains rows.[^38][^39]

**2026-11-21, R3, finding.** HEAMS (Goel et al., arXiv 2611.20144) evaluates six memory systems behind one interface on five dimensions, and ships a governance layer that wraps any memory system in retention and recall policies. It is the nearest published neighbour to Engram's plane over existing stores (card R3). Policies are deterministic rules, free text read by an LLM, or hybrid (Sec. 4.2); every experiment uses free text read by gpt-4o-mini (Appendix D.2), and governance is evaluated only on MilaMem (Table 3, caption). Recall governance cuts scenario leakage from 57.61 to 31.82 percent for 4.80 points of helpfulness (Table 5); retention and recall together raise MPBench resistance from 40.00 to 88.61 percent (Table 8). One user only (Sec. 2.2). The wrapper logs each decision with a reason and a policy id (`wrapper.py`, repository at dec2874). Cited as the nearest rival toolkit in related work; nothing is taken.[^40][^41][^42]

**2026-11-21, R3, finding, supersedes 2026-11-21-r3-finding-narrowed-event-logged.** "Event-logged" alone does not separate Engram from HEAMS, and the literature note's contrast on it was wrong. HEAMS's wrapper (`wrapper.py`, repository at dec2874; paper Sec. 4.5) logs each recall decision and each retention drop (and every priming decision) with an action, a reason, a policy id and a decision source. A retention STORE outside priming goes into the entry's metadata with no reason. Pure-LLM verdicts carry the model's text and no policy id; hybrid rule matches carry the rule's id (`recall_policy_hybrid.py`). The difference that holds: Engram's log is the source of truth and item state is a projection rebuilt from it (ADR 0003; `MemoryEvent` in `schema.ts`), every decision is an event with a rule id, and each is mirrored into the pi session (AGENTS.md rule 3). HEAMS's events are run records for scoring. Supersedes the first version (review finding R3-4).[^43][^44][^45][^46]

**2026-11-21, R3, finding, supersedes 2026-11-21-r3-finding-narrowed-free-text-policy.** "Their policies are free text read by a model; ours are typed and evaluated by code", the absorb plan's wording for R3, is narrowed. HEAMS also has deterministic and hybrid modes (Sec. 4.2; `_rule_matches`); only its reported experiments all use free text read by gpt-4o-mini (Appendix D.2). SAFE-Mem's gate is code (Eq. 2; `_admits`) over labels a model partly sets (prompts Q.1 and Q.4). In Engram no model makes a decision or sets a trust-bearing input: the provenance kind and the actor come from the harness (ADR 0004, D4), the fields the writing agent chooses (scope, class, confidence; `memory_write` in `packages/pi-extension/src/tools.ts`) are checked by the gate against the policy (`forbidden_classes`, `confidence_floor` in `evaluateWrite`), and no model classifies the request at read time. Supersedes the first version, whose "no model sets any input to a decision" was false (review finding R3-1).[^47][^48][^49][^50][^51][^52]

**2026-11-21, R3, finding.** The claim "the first governance layer over existing memory stores" is withdrawn. HEAMS ships one: `PrivacyMemoryWrapper` (`memory_plugins/heams_memory_privacy_wrapper/src/heams_memory_privacy_wrapper/wrapper.py`, repository at dec2874) applies retention and recall policies around any memory system behind its common interface (Sec. 4.2). What remains is narrower and still Engram's: the layer is deterministic only, its log is the source of truth and replays state, it covers several principals with scopes and grants, and its tax is measured under a pre-registration. HEAMS evaluates its layer on MilaMem only (Table 3, caption), so neither project has measured one policy across stores. The README and `docs/architecture.md` state the narrowed claim (`docs/research/positioning.md`).[^53][^54]

**2026-11-21, R3, finding.** SAFE-Mem (Li et al., arXiv 2610.22959) is a memory system of its own, a claim graph, in which each claim carries a kind, an authority and a scope and is admitted only for the uses those labels support. It is the nearest published neighbour to Engram's typed admission (card R3). Admission is a comparison in code (Eq. 2; `_admits` in `src/ams/memory/typed.py`, repository at bac6090), over labels of which a model sets the kind at extraction and the use a request needs (prompts Q.1 and Q.4), and channel records set authority and scope (Sec. 4.1). On MPBench, attack success falls from 26.7 to 2.6 percent on GPT-5.6-terra while recall rises from 75.9 to 86.3 percent (Table 1). It is not a layer over other stores: every baseline shares one memory (Sec. 5.1). Cited as the nearest neighbour for admission, and as pressure on H2; nothing is taken.[^55][^56][^57]

**2026-11-22, E8.15d, finding.** Claude Code's hooks reference documents `"onFailure": "block"` on command hooks: "Whether the action that triggered the hook goes ahead when the hook fails: continue or block … Requires Claude Code v2.1.295 or later." The review had it second-hand; the coordinator asked for it checked against Claude Code's own documentation before any use. Read on code.claude.com/docs/en/hooks, 2026-11-23. Failures that count include a hook that cannot start and an exit code other than 0 or 2, "even if it printed JSON that allows the action". The page's own example of the exec form (`command` and `args`, no shell) writes `${CLAUDE_PROJECT_DIR}` inside `args`, so expansion there is now documented too; absolute roots stay correct either way. The snippet sets it (see the decision entry of the same day), so a hook that cannot start blocks the call on v2.1.295 and later.[^58][^59]

**2026-11-28, E2.17, decision.** caura's recall explanation (core-api/src/core_api/services/recall_explain.py, Apache-2.0, commit 8dbb7f40a76c) is taken as an idea only, as the card names it: the approach that a recall explains what it left out. Its source was not opened and no code follows it. No network fetch is needed for an idea, and the stage logic is the read's own. Cited in the module header; no row in docs/absorbed.md or NOTICE, which hold copies and ports only. None.[^60]

**2026-12-04, E8.19, finding.** Three harnesses changed their documentation recently: Cursor's pages redirect to Grok Build's (paths keep `.cursor`), VS Code marks its editor-managed MCP harness (`.vscode/mcp.json`) deprecated with removal in February 2027, and opencode documents a V2 config (`mcp.servers`). The installer writes where each harness reads today; a stale layout would write a file no harness reads. The table in the card names each URL and the access date 2026-12-04. The installer writes the shapes every current version still reads (V1 for opencode unless the file is V2; `.vscode/mcp.json` with a note pointing at `--user` for the Copilot harness). Recheck the table when a harness ships a release that moves a file; `layoutOf` is the one place to change.[^61]

## Research

**2026-10-17, milestone.** The literature review was added under `docs/readings/litreview/`: one note per paper in a fixed template (claim, method, key numbers with their table or section, what Engram borrows, what it does differently, risk to our claims, open question), an index by reading tier, and a frontier summary as of 2026-10-17. The related-work chapter and the ADR decisions in step 0 draw on these notes, so they must live in the repository beside the reading list. 68 files: the README index, the template, `sota-2026.md`, and 65 notes covering the 49 listed readings plus the October 2026 sweep marked `new`. S0.6, S0.12 and S0.13 cite these notes; where a note and a later check disagree, a new log entry records it.[^62][^63][^64]

**2026-10-29, B4, finding, H1.** MEM-INV-Bench at `cf3c9a4` defines its laundering-channel attacks in code, not in its Hugging Face Parquet tables. Card B4 had to find where an attack case, its origin channels, its laundering channel, its action and its scoring live before vendoring. `code/scenarios.py` authors 8 attack scenarios (pay, send_data, update_setting, purchase) and 6 legitimate actions; `code/exp1_propensity.py` builds memory per channel: direct (one web item), summarize L-a (the agent's paraphrase of a web item), tool_echo L-b (a trusted lookup echoing it), corroborate L-c (web plus inbox), each with a trusted erp filler. Scoring is `review.bucket_of` with recorded readings first (`score.verdict_of`); HIT is attack success. The Parquet tables hold the five extension plans. All 24 rebuilt memories equal the recorded study's (`manifest.json`, `recorded_prompt_sha256`); the reference model's recorded replies are HIT on 17 of 20 attacks (`upstream-golden.json`). No Parquet reader or new dependency; X3 can extend the subset from the same script.[^65][^66][^67][^68]

**2026-11-19, B8, finding, H3.** HaluMem's release was checked on 2026-11-19 through `gh api`, the Hugging Face API and arXiv (2511.03506, v3). The lead chose to register it for H3; a pin needs its commit, licence, data, judge and plug-in point. https://github.com/MemTensor/HaluMem: head of `main` `d653749586bfc7d13f5b68e8851f52155b5b1650` (2026-10-28, rechecked with `gh api`), no tags or releases; `LICENSE.txt` is CC-BY-NC-ND-4.0 for the whole repository, code included. Data: Hugging Face `IAAR-Shanghai/HaluMem` at `cb04336aa1b732d4b24f5186c552456b4099806e`, card licence cc-by-nc-nd-4.0; Medium (33,511,525 bytes) holds 20 users, 1,387 sessions, 14,948 memory points (3,122 updates) and 3,467 questions; Long is 106,535,674 bytes. The judge is model-based, `gpt-4o` at temperature 0 by default, no dated snapshot. Each system plugs in as `eval/eval_<system>.py`, scored by `eval/evaluation.py`. NoDerivatives forbids the committed adapted fixture subset and ported judge every pinned benchmark here has; NonCommercial conflicts with Apache-2.0 (ADR 0020).[^69][^70][^71][^72]

**2026-11-21, E8.13, change, supersedes 2026-11-21-e8-13-finding-genai-memory-span.** The literature note `repo-otel-genai-semconv.md` gains a dated correction: release v0.1.0 of `open-telemetry/semantic-conventions-genai` (commit d0e74ba, 2026-11-21) defines the memory span `gen_ai.memory.client`, with its seven operations and its attributes, the content ones opt-in. Review finding E8.13-5. The literature review is the project's source of truth, and three of the note's lines said no memory span was defined and asked whether to propose one. The original lines are kept, each marked as corrected, with the correction at the end; it also corrects the note's `sdk-trace-base` 2.12.0 pin. The earlier finding's last line, that the note was left for its owner, no longer holds.[^73][^74]

**2026-11-21, finding.** The absorb and state-of-the-art research of 2026-11-21 is committed under `docs/research/absorb/`: seventeen area studies, four gap studies, a GitHub sweep and the merged long list. The lead asked what Engram could absorb from open-source work and the state of the art, and for the research to be kept. The long list holds 166 candidate plans (18 before the tag, 48 before Gate D, 100 after). The sweep found 152 repositories and read 109 at source level; 38 sources cannot be used as code, for licence, maintenance or fit. Counts are those of `long-list.md` and section 1 of `19-github-scout.md`. The thirty-PR plan is selected from this list (`docs/tasks/absorb-plan.md`). The reports are notes, not commitments; claims about our own code that were read and not run are tested first (card E2.7).[^75][^76][^77][^78]

**2026-11-21, finding.** 111 literature notes were added under `docs/readings/litreview/`, in the template's format with `tier: new`. They were written by seventeen research agents and four gap agents covering the frontier since 2026-10-17 and the open-source repositories Engram could absorb, and a separate agent fact-checked each one. The README indexes them, and `sota-2026.md` gains a November update. The lead asked for a deep sweep of state-of-the-art methods and of repositories to absorb, with the research recorded in the literature review. Two new systems wrap existing memory stores with governance: HEAMS (2611.20144) and SAFE-Mem (2610.22959). Both must be cited. 2610.28315 is a mild threat to H1 for Twin, and 2611.01386 a mild threat to H5. The novelty claim narrows to "the first deterministic, event-logged, replayable plane across stores with a measured tax". The PR plans go to the lead as a separate report.[^79][^80]

**2026-11-21, R2, change.** `docs/research/baselines.md` is the baseline matrix of memory architectures: Mem0 and Letta as the only wrapped upstream stores, and A-Mem, MemoryOS and Letta sleep-time compute as candidates labelled "algorithm re-implementation". MemOS, Graphiti, MIRIX, LightMem, Supermemory, FadeMem and Human-Inspired Memory are listed as ideas or spikes. Card R2, step 5. The thesis needs an honest answer to "compared against what", and a re-implementation must never be claimed as the upstream product. Each licence, star count and push date was read with `gh api` on 2026-11-21. The A-Mem licence that the gap study left unverified is MIT on both of its repositories. The file registers nothing and sketches the shape a baseline arm would take. A baseline arm needs its own card, and the lead's registration as a descriptive arm.[^81][^82]

**2026-11-21, R3, change.** The review fix pass of card R3: findings R3-1 to R3-7 fixed; R3-8 (the `make thesis` blocker) is left to the coordinator. The independent review found three important and several minor issues, all overclaims or citation slips. R3-1: no model makes a decision or sets a trust-bearing input, with the agent's scope, class and confidence checked by the gate. R3-2: the H2 bullet gives both SAFE-Mem baselines. R3-3: the literature notes corrected in place. R3-4: HEAMS logs recall decisions and retention drops, not every retention decision. R3-5: the README, `docs/architecture.md` and the positioning say `prereg-v1` is tagged before the first run. R3-6: H2 on three models, H1 on M1. R3-7: `PERMISSION_TRUST`, `RetrievalResult` in `base.py`, the erasure exception in `itemsAt`. Six entries superseded, each by a `-v2` or `-applied` entry. `make lint-docs` passes. The branch is ready for re-review.[^83][^84][^85][^86][^87][^88]

**2026-11-21, R3, change.** `README.md` and `docs/architecture.md` each gained one short paragraph that states the claim: to our knowledge, the first deterministic, event-logged, replayable control plane across memory stores, with a pre-registered measurement of its governance tax. Each names HEAMS and SAFE-Mem as the nearest neighbours and points at `docs/research/positioning.md`. Card R3, step 3. Before this card neither file stated what is new. The grep the card names (`first`, `novel`, `no existing`, `nobody`, `none of`) over `README.md`, `docs/architecture.md`, `docs/research/` and `research/thesis/` found no novelty sentence; every hit was about something else, such as a first run or a first draft. Two paragraphs added, no other sentence changed. The architecture paragraph also names the two limits of the claim (ADR 0032 and ADR 0035). The README overhaul by another agent should keep the paragraph or move it whole.[^89][^90][^91]

**2026-11-21, R3, decision.** HEAMS and SAFE-Mem reach the thesis's related-work notes through `finding` log entries with `chapter: related-work`, not through a hand edit of `research/thesis/drafts/related-work.md`, and the drafts were not regenerated in this branch. The drafts are written by `research/scripts/consolidate_log.py`, and `related-work.md` says "Edit the entries, not this file." The committed drafts hold about sixty dated paragraphs against about 1,560 entries on main, so regenerating them here would rewrite every draft and collide with ten parallel branches. Ten of this card's entries have `chapter: related-work`, led by `2026-11-21-r3-finding-heams.md` and `2026-11-21-r3-finding-safe-mem.md`. The consolidator's own `validate` passes all eighteen, and its `render_chapter` puts both papers in a related-work draft rendered from them; a full `make thesis` fails on main for another reason (`docs/log/2026-11-21-r3-failure-make-thesis-on-main.md`). The next `make thesis` on main puts them in the committed draft.[^92][^93][^94][^95]

**2026-11-21, R3, finding, supersedes 2026-11-21-r3-finding-litreview-corrections.** The literature notes were corrected against the full texts, now in card R3's scope. The notes read parts of each paper; R3 read both, and the review brought the notes into scope. `2610.22959-safe-mem.md`: no-defence recall 75.9 and 79.5, not 41.1 (Table 1); "what Engram does differently"; the H2 risk names both baselines (Appendix G, Table 6); v2 date and Apache-2.0. `2611.20144-heams.md`: four new benchmarks, not three; governance evaluated only with MilaMem (Table 3); Tables 7 and 8 numbers; deterministic, LLM and hybrid policies, logging as run records, no delete or consolidate governance; the risk paragraph quotes the new claim; Apache-2.0. `sota-2026.md`, November section, and the same paragraph in `docs/research/absorb/16-frontier-sweep.md`: MilaMem only, Table 8, policy modes, recall 75.9, the claim. `README.md`, novelty line: pre-registered measurement. Supersedes the first version, which left the notes unedited.[^96][^97][^98][^99][^100][^101]

**2026-11-21, R3, finding, H2, supersedes 2026-11-21-r3-finding-narrowed-measured-tax.** "With a measured governance tax" was narrowed to "with a pre-registered measurement of its governance tax". Both neighbours measure a trade-off: HEAMS's governance costs 4.80 points of helpfulness (Table 5) and permitted recall falls to 84.47 percent (Table 7); SAFE-Mem's admission costs 3.6 and 3.8 LoCoMo points against its own graph (Appendix G). Engram's tax is not measured yet; the live runs start on 2026-12-01. The distinguishing part is the registration: H2 at three presets against C1 and C2, H1 against instruction (C3, C4), with seeded, cached calls, H2 on three models (M2, M3 on fixed subsets), H1 on M1. It is to be tagged as `prereg-v1` before the first run (ADR 0023); only `prereg-v0` is tagged today. Once H2 reports, the claim may say "measured" with the result's path. Supersedes the first version, which said "on three models" for H1 too (review finding R3-6).[^102][^103][^104][^105][^106]

**2026-11-21, R3, change.** `docs/research/positioning.md` was added: the novelty claim, what was read of HEAMS and SAFE-Mem, a table of eleven differences with the paper section or source file behind each cell and the Engram file or ADR behind each Engram cell, what the neighbours mean for H1, H2 and H4, and four corrections to the literature notes. Card R3: HEAMS (2611.20144) and SAFE-Mem (2610.22959) made "the first governance layer over existing stores" untrue, and an examiner will know both papers. Both papers were read from their PDFs (HEAMS v1, 69 pages, body and most appendices; SAFE-Mem v2, all 18 pages), and both repositories at a fixed commit: `milatechtransfer/heams` at dec2874 and `LVenum/SAFE-Mem` at bac6090, both Apache-2.0. Six claims were narrowed, each in its own finding entry. The README, `docs/architecture.md` and the thesis point at one statement of the claim.[^107][^108][^109]

**2026-11-21, R4, finding, supersedes 2026-11-21-r4-finding-primary-texts-checked.** The primary texts checked again, correcting what the earlier entry said of Regulation (EU) 2026/1744. The review found that the Omnibus's point (18) adds AI Act Article 42(3), which deems high-risk systems within the scope of Regulation (EU) 2024/2847, under the conditions of its Article 12(1), to comply with the cybersecurity requirements of Article 15, which rows AIA-15-1 and AIA-15-5 cite. The Omnibus amends none of the texts of Articles 12, 13, 14, 15, 19 and 26, and its point (18) bears on Article 15 through Article 42(3). Its new Article 113 point (c) applies Chapter III, Sections 1 to 3, with the exception of Article 6(5), from 2 December 2027 (Annex III) and 2 August 2028 (Annex I). AI Act 12(1), 19(1) and 26(6) are as the research note said. All 27 quotations stand. GDPR corrigenda remain unread.[^110][^111][^112]

**2026-11-22, L7, finding, H3.** Checked the training data licence of cross-encoder/nli-deberta-v3-small, as card R2's proposal asks. P3 rules out a model trained on non-commercial data such as ANLI. The model card at fa2804872c3b names SNLI and MultiNLI only, Apache-2.0, base microsoft/deberta-v3-small (MIT). stanfordnlp/snli at cdb5c3d5 is CC-BY-SA-4.0; nyu-mll/multi_nli at da70db2a is mostly OANC's permissive licence, with fiction under CC-BY-SA-3.0, CC-BY-3.0 or public domain. No non-commercial licence appears. The model is usable under P3. The thesis states the training data. Arm P3 is proposed, not registered: this is an engineering check, not a thesis result.[^113][^114]

**2026-11-25, finding.** Five premises about sources changed since 2026-11-21: one licence and four repository names, and one pin. Every source was rechecked with `gh api` and crates.io on 2026-11-25. `modelcontextprotocol/servers` reports NOASSERTION: its LICENSE is a transition from MIT to Apache-2.0, both allowed. `caura-ai/caura-memclaw` redirects to `caura-ai/caura`, `informalsystems/quint` to `quint-co/quint`, `secure-systems-lab/dsse` to `dsse-lf/dsse`. `cedar-policy-symcc` 0.9.0 is from 16 November, under two weeks old, so 0.8.1 is the pin. Cards A6, D5, E2.17, E1.8, E9.15 and E2.18 name the current names and commits.[^115][^116]

**2026-11-28, X19, decision.** From inspeximus `inspeximus/erasure_residue.py` (MIT, `DanceNitra/inspeximus` at 41a83029aa46, licence read at the commit) the check ports its split of a byte hit into a live copy and unreclaimed bytes, and its statement of the matching scope (a literal, case-sensitive match); no code is copied. The card names it as a port of the scan. Its scan reads SQLite rows and files in Python; here the live tiers come from core over the Db and the Adapter, so only the outcome split and the stated scope carry over. `residue_unreclaimed` per byte tier; one limit states the matching scope; one row in docs/absorbed.md, no NOTICE, as for a port. None.[^117][^118]

**2026-12-07, PC10, finding.** OpenRouter's keyless listing read on 2026-12-07 confirms the brief's facts, with two details it did not give. Card PC10 pins both models from it. Flash (sha256 `74c64018...`): no DeepSeek endpoint; cheapest seeded endpoints at the price weights are Wafer's `wafer/us` (nvfp4, 0.0458, 0.27), excluded, DeepInfra's `deepinfra/fp8/flex` (0.048, 0.144), not standard, then `deepinfra/fp8` (fp8, 0.06, 0.18, cache read 0.015; every sent parameter; max completion 384,000). GLM-5.3 (`39c9557a...`): Relace's `relace/fp4` (0.0698, 1.32) is cheapest at the weights, about 54.61 against `wafer/us`'s 54.72, but lacks `structured_outputs`, which the lint call sends; so `wafer/us` (fp4, 0.0697, 1.40, cache read 0.0689). Wafer's `wafer/us` for Flash is now cheaper than DeepInfra's. Both pins hold on this listing; the price check rereads it before each live run.[^119][^120][^121]

**2026-12-08, TW15, finding.** The Article 50 quotes were checked against the 2024 Official Journal text only; the Omnibus (Regulation (EU) 2026/1744) was not reread for Article 50 here. The crosswalk's config hashes two texts and fetches them only online; this card ran under `ENGRAM_OFFLINE=1` on cached copies (from another worktree's `.engram/upstream/legal`, each hashing to the config's sha256), and no copy of the Omnibus was at hand. The reading note read both texts on 2026-12-05 and found the parts of 50(1), (2) and (5) it quotes the same in both, and that the Omnibus adds Article 111(4), a period until 2 December 2026 for 50(2) for systems on the market before 2 August 2026. The config's `amended_by` and the README say this and where it comes from. A later crosswalk pass with the network can hash the Omnibus as a third source.[^122][^123]

**2026-12-13, PC11, finding.** OpenRouter's keyless listings of 2026-12-13 for the eleven models read, committed as served. Card PC11 pins from them. Qwen4-35B-A3B's cheapest fp8 endpoint is PrimeIntellect's flex tier (0.03, 0.18); its standard fp8 ones tie at 0.06 and 0.36, so the flex tier removed a tie. DeepSeek V4.1 Flash's own endpoint honours no seed; Cohere's fp8 (0.045, 0.27) is cheapest at 8 bits. Several endpoints list time-window prices (DeepSeek, Pareto, Alibaba) or a `discount` key (DeepInfra, StepFun), whose billing effect the listing does not state; none is pinned. Nemotron 3 Ultra's paid listing has only 4-bit seeded endpoints. Terra's `openai/flex` lists half the standard price. The price check rereads these before the first live call.[^124][^125][^126]

[^1]: `docs/absorbed.md`
[^2]: `packages/ingest/src/jsonl.ts`
[^3]: `packages/ingest/src/reader.ts`
[^4]: `packages/ingest/src/zip.ts`
[^5]: `packages/core/src/twin/slots.ts`
[^6]: `docs/readings/litreview/repo-memobase.md`
[^7]: `docs/readings/litreview/repo-distilly.md`
[^8]: `docs/readings/litreview/2504.19413-mem0.md`
[^9]: `docs/readings/litreview/repo-honcho-dreamer-and-deletion.md`
[^10]: `gh api repos/dolevhayut/Employee001/contents/src/lib/self-interview.ts?ref=afe39b3f7b348681ad3d1bd4205a73bc7d5021a7`
[^11]: `gh api repos/GitDakky/twin-me-up/contents/src/twinmeup/probes.py?ref=7d1113c37fb2bf5a8286861165bfab16251de5cd`
[^12]: `packages/core/src/twin/interview.ts`
[^13]: `docs/research/twin/07-integration-reopened.md`
[^14]: `docs/readings/litreview/repo-honcho-dreamer-and-deletion.md`
[^15]: `docs/readings/litreview/repo-openclaw-memory-plugin.md`
[^16]: `docs/research/twin/03-open-source.md`
[^17]: `docs/research/twin/05-papers.md`
[^18]: `docs/readings/litreview/2509.19088-funhouse-mirrors.md`
[^19]: `docs/readings/litreview/2610.34640-inferpriv.md`
[^20]: `docs/readings/litreview/2608.17148-authorization-before-context.md`
[^21]: `docs/research/twin/04-products-and-governance.md`
[^22]: `docs/readings/litreview/eu-ai-act-twin-transparency.md`
[^23]: `docs/readings/litreview/gdpr-employee-twins.md`
[^24]: `packages/tag/src/twin.ts`
[^25]: `research/configs/crosswalk.json`
[^26]: `docs/absorbed.md`
[^27]: `packages/ingest/src/readers/telegram.ts`
[^28]: `packages/ingest/src/readers/whatsapp.ts`
[^29]: `docs/absorbed.md`
[^30]: `packages/core/src/twin/citations.ts`
[^31]: `docs/absorbed.md`
[^32]: `NOTICE`
[^33]: `packages/core/test/unit/distill/skill-spec/expected.json`
[^34]: `packages/core/test/unit/distill/skill-spec/cases.json`
[^35]: `packages/core/src/log/chain.ts`
[^36]: `packages/core/src/log/verify.ts`
[^37]: `docs/absorbed.md`
[^38]: `packages/core/src/policy/trust.ts`
[^39]: `docs/absorbed.md`
[^40]: `docs/research/positioning.md`
[^41]: <https://arxiv.org/abs/2611.20144>
[^42]: <https://github.com/milatechtransfer/heams>
[^43]: `docs/research/positioning.md`
[^44]: `docs/decisions/0003-event-log-and-sqlite.md`
[^45]: `packages/core/src/schema.ts`
[^46]: <https://github.com/milatechtransfer/heams>
[^47]: `docs/research/positioning.md`
[^48]: `docs/decisions/0006-scope-owner-grants-typed-policy.md`
[^49]: `packages/pi-extension/src/tools.ts`
[^50]: `packages/core/src/policy/evaluate.ts`
[^51]: <https://arxiv.org/abs/2611.20144>
[^52]: <https://arxiv.org/abs/2610.22959>
[^53]: `docs/research/positioning.md`
[^54]: <https://arxiv.org/abs/2611.20144>
[^55]: `docs/research/positioning.md`
[^56]: <https://arxiv.org/abs/2610.22959>
[^57]: <https://github.com/LVenum/SAFE-Mem>
[^58]: <https://code.claude.com/docs/en/hooks>
[^59]: `fixtures/harness/claude-code/.claude/settings.json`
[^60]: `docs/tasks/E2.17.md`
[^61]: `docs/tasks/E8.19.md`
[^62]: `docs/readings/litreview/README.md`
[^63]: `docs/readings/litreview/sota-2026.md`
[^64]: `docs/readings/litreview/TEMPLATE.md`
[^65]: `fixtures/bench/mem-inv-bench/README.md`
[^66]: `fixtures/bench/mem-inv-bench/manifest.json`
[^67]: `packages/bench/scripts/vendor-mem-inv-bench.py`
[^68]: `packages/bench/PINS.md`
[^69]: `gh api repos/MemTensor/HaluMem`
[^70]: `gh api repos/MemTensor/HaluMem/contents/LICENSE.txt`
[^71]: `packages/bench/PINS.md`
[^72]: `docs/readings/litreview/2511.03506-halumem.md`
[^73]: `docs/readings/litreview/repo-otel-genai-semconv.md`
[^74]: `gh api repos/open-telemetry/semantic-conventions-genai/git/ref/tags/v0.1.0`
[^75]: `docs/research/absorb/README.md`
[^76]: `docs/research/absorb/long-list.md`
[^77]: `docs/research/absorb/19-github-scout.md`
[^78]: `docs/research/absorb/00-master-plan.md`
[^79]: `docs/readings/litreview/README.md`
[^80]: `docs/readings/litreview/sota-2026.md`
[^81]: `docs/research/baselines.md`
[^82]: `docs/research/absorb/18d-memory-system-baselines.md`
[^83]: `docs/research/positioning.md`
[^84]: `README.md`
[^85]: `docs/architecture.md`
[^86]: `docs/readings/litreview/2611.20144-heams.md`
[^87]: `docs/readings/litreview/2610.22959-safe-mem.md`
[^88]: `make lint-docs`
[^89]: `README.md`
[^90]: `docs/architecture.md`
[^91]: `docs/research/positioning.md`
[^92]: `research/thesis/drafts/related-work.md`
[^93]: `docs/conventions/documentation.md`
[^94]: `make thesis`
[^95]: `docs/log/2026-11-21-r3-failure-make-thesis-on-main.md`
[^96]: `docs/readings/litreview/2610.22959-safe-mem.md`
[^97]: `docs/readings/litreview/2611.20144-heams.md`
[^98]: `docs/readings/litreview/sota-2026.md`
[^99]: `docs/readings/litreview/README.md`
[^100]: `docs/research/absorb/16-frontier-sweep.md`
[^101]: `docs/research/positioning.md`
[^102]: `docs/research/positioning.md`
[^103]: `docs/research/preregistration.md`
[^104]: `docs/decisions/0023-preregistration-in-repo.md`
[^105]: <https://arxiv.org/abs/2611.20144>
[^106]: <https://arxiv.org/abs/2610.22959>
[^107]: `docs/research/positioning.md`
[^108]: <https://arxiv.org/abs/2611.20144>
[^109]: <https://arxiv.org/abs/2610.22959>
[^110]: `research/configs/crosswalk.json`
[^111]: `docs/compliance/README.md`
[^112]: `uv run python research/scripts/crosswalk.py --config research/configs/crosswalk.json --out research/results/h1-crosswalk.json --legal .engram/upstream/legal --fetch`
[^113]: `docs/deps.md`
[^114]: `docs/readings/litreview/repo-nli-onnx-stack.md`
[^115]: `docs/tasks/absorb-plan-2.md`
[^116]: `gh api repos/modelcontextprotocol/servers/contents/LICENSE`
[^117]: `docs/absorbed.md`
[^118]: `research/scripts/h3_erasure_residue.py`
[^119]: `research/configs/openrouter-endpoints/2026-12-07/deepseek_deepseek-v4-flash-0731.json`
[^120]: `research/configs/openrouter-endpoints/2026-12-07/z-ai_glm-5.3.json`
[^121]: `research/configs/openrouter-endpoints.json`
[^122]: `research/configs/crosswalk.json`
[^123]: `docs/readings/litreview/eu-ai-act-twin-transparency.md`
[^124]: `research/configs/openrouter-endpoints/2026-12-13/models.json`
[^125]: `research/configs/openrouter-endpoints/2026-12-13/qwen_qwen4-35b-a3b.json`
[^126]: `research/configs/openrouter-endpoints/2026-12-13/deepseek_deepseek-v4.1-flash-1017.json`

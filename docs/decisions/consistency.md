# Consistency of the decision records

Card ADRC, 2026-12-01, on main after #202, brought up to date with #203 (card E9.13) when main was merged. The lead's instruction of 2026-11-28 allowed new ADRs as needed, "none contradicting another" (`docs/tasks/lead-decisions.md`, "The lead's answers, 2026-11-28"). This file checks that the 54 ADRs, with every amendment they carry, agree with each other and with the code after the second absorb plan, ADR 0054 and the merges of 2026-12-01.

## How it was read

Every ADR file 0001 to 0054 was read in full, amendments included, in six subject clusters, with `docs/architecture.md`, AGENTS.md, `docs/tasks/lead-decisions.md`, `docs/research/preregistration.md` and `docs/tasks/poc-plan.md` where they bear on a decision. Every contradiction below, and every code finding, was then checked again against the passages and the code it cites. No test was run: each code check is by reading, with the file named.

Verdicts:

- **agree**: the two say compatible things.
- **refine**: one narrows, extends or supersedes part of the other, and the later one says so, or the narrowing is plain and harmless. "stated" means the later record names the earlier one; "plain" means it does not, and nothing is lost by that.
- **contradict**: read literally, both cannot hold, and neither said which wins. A later record that overrides an earlier sentence without naming it is a contradiction (an unstated supersession).

What needs the lead: a resolution that would change what a decision the lead made means, where no answer of the lead and no item decided under the lead's delegation already settled it. Where an answer or a delegated item had settled the matter and only the pointer was missing, card ADRC wrote a dated amendment in the later record that names the earlier one and says which holds, citing what settled it; no accepted decision's text was edited. Each such amendment ends "Recorded by card ADRC" and has one `decision` entry under `docs/log/2026-12-01-adrc-decision-*.md`.

## Summary

| | count |
|---|---|
| pairs checked | 268 (nine added by card E8.7 for ADR 0055, rows N7 to N15; one by card E8.10, row R8; four by card E9.3 for ADR 0058, rows N16 to N19; two by card TW1, rows G17 and G18; two by card TW38, rows I6 and I7; one by card TW3, row G19; three by card TW4 for ADR 0066, rows I8 to I10; two by card TW6, rows S17 and R9; one by card TW31, row P7; one by card TW48, row N20; one by card TW9, row S18; one by card TW39, row O7; three by card TW7, rows R10, P8 and S19; two by card TW61, rows P9 and P10; four by card TW40, rows G20 to G23; two by card TW2, rows G24 and I11; two by card TW12, rows G25 and S20; four by card TW8 for ADR 0067, rows G26 to G29; three by card TW13, rows R11, I12 and S21; five by card TW11, rows G30 to G34; four by card TW14, rows G35, R12, I13 and S22; seven by card TW16, rows Q4, Q5, G36, G37, R13, I14 and E10; one by card TW34, row I15; two by card TW17, rows G38 and R14; six by card TW19 for ADR 0070, rows G39 to G42, R15 and S23; eleven by card TW62 for ADR 0071, rows G43 to G47, M9, I16, I17, O8, C8 and S24; three by card TW18, rows G48, R16 and E11; twenty-three by ADR 0072, the Govern plan, rows G49, R17 to R19, E12, E13, L9 to L11, P11, W6, O9, O10, C9, Q6, S25 to S27, N21, V5, V6, D9 and M10; sixteen by ADR 0073, the Govern plan revised, rows G50, R20 to R22, E14, L12, L13, I18, I19, O11, S28 to S30, X15, V7 and V8; three by ADR 0073's amendment of 2026-12-13, the category axis, rows R23, O12 and P12; one by card GV9, row E15; one by the review of card GV18, row E16; one by card GV19, row E17; two by card GV36 for ADR 0074, rows I20 and S31) |
| agree | 85 (card TW2 judged I4, M5 and M8 again: refine, stated) |
| refine | 155 (stated 147, plain 8) |
| contradict | 26 |
| contradictions resolved by an amendment | 25, by 24 amendments in 15 ADR files (AM18 by card TW1; AM19, AM20 and AM21 by card TW38; AM22, AM23 and AM24 by card TW2) |
| contradictions left to the lead | 1 (R3), answered on 2026-12-01 and resolved by amendments to ADRs 0047 and 0042 |
| code findings, each with a backlog row | 17 |
| questions for the lead | 4, all answered on 2026-12-01 (section "Questions for the lead") |

## The matrix

### G. Grants and consent

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| G1 | 0006, 0021 | a person scope is read only by membership and the matrix, or a live grant | agree | 0006 decision; 0021 decision |
| G2 | 0006, 0026 | grants never authorise a write | agree | 0006 D4; 0026 P5-15 |
| G3 | 0006, 0034 | only the owner moves an item or changes its grants | refine, stated | 0006 amendment of card RV7; 0034 decision 6 |
| G4 | 0021, 0034 | the operation behind a consent grant | refine, stated | 0034 Supersedes line |
| G5 | 0026, 0034 | does a promotion's new version keep its grants | **contradict** | 0026 amendment of card E2.5, "keeps ... grants"; 0034 decision 6 and item 35, a non-owner's promotion carries none. Resolved: AM1 |
| G6 | 0021, 0004 | `external` content carries no grants | refine, stated by 0004 | 0004 schema version 1 amendment; 0021 D4 |
| G7 | 0030, 0034 | the one-year cap against GateMem's open-ended grants | refine, stated by 0034 | 0034 amendment of card E2.21 (cap kept out of the presets) |
| G8 | 0034, 0040 | the owner acting as user is exempt | agree | 0034 decision 6; 0040 decision 3 |
| G9 | 0034, 0042 | the HTTP actor is self-asserted "until authentication exists" | refine, plain (the condition is met) | 0034 decision 8; 0042 decision 4 |
| G10 | 0034, 0047 | what a by-id read shows of grants | agree | `disclosedItem` in `packages/core/src/plane/read.ts` |
| G11 | 0034, 0049 | a guard-held item with live grants needs an independent reviewer | agree | 0049 decision 5 (E99-2) |
| G12 | 0034, 0053 | a grant change bumps the version, so it closes an open request | agree | 0053 decision 3; `packages/core/src/plane/approvals.ts` |
| G13 | 0021, 0052 | consent is the person's, in the person's own profile | agree | 0052 decision 1 |
| G14 | 0040, 0052 | the owner exemption reaches the downgrade rule only | agree | 0040 decision 3; 0052 decision 3 |
| G15 | 0049, 0039 and 0004 | can a screen-held item carry grants | **contradict** | 0049 decision 5, "carries no grants"; 0039 decision 5 (the screen reads `tool` and `document`); 0004 D4 (only model, compaction and external carry none). Resolved: AM16; code finding F1 |
| G16 | 0010, 0034 | a handover keeps grants; erasure deletes them | agree | 0010 amendment of card E9.7; 0034 Offboarding and adoption |
| G17 | 0049, 0060 | can an agent give the owner's acceptance itself | **contradict** | 0049, "the approval is user-sourced, so the agent cannot give it to itself"; 0060 decision 4, the delegate's authority actor is the owner with source `user`. Resolved: AM18 (card TW1, 2026-12-05); decision 3's "so it can never accept; neither surface exposes promotion at all", the same subject, by AM23 (card TW2, 2026-12-06): `memory_promote` and `memory_approve` accept as the owner under delegated authority |
| G18 | 0021, 0062 | does model content carry no grants through import | refine, stated by 0021 and 0062 | 0021 D4; 0062 decision 5; both amendments of card TW1, 2026-12-05: an import keeps its importer's source |
| G19 | 0034, 0049 | may a candidate in its owner's own person scope take a grant before its acceptance | refine, stated by 0034 and 0049 | 0034 decision 2; 0049 decision 4, its amendment of 2026-12-03 ("Never blocked") and card TW1's ("Not changed"); both amendments of card TW3, 2026-12-05: a grant change adding a live grant there is refused under `engram/grant/candidate`, and the owner alone never accepts a candidate carrying one (`engram/promote/owner-grants`); a shared scope's candidate takes one as before |
| G20 | 0052, 0060 | may an agent declare or lift its person's opt-out | refine, stated by 0052 | 0052 decision 1 ("No command declares one") and its amendment of card TW40, 2026-12-05: declaring narrows what is recorded, a governance act a delegate makes as user (0060 decision 4, attested by decision 5); withdrawing is the person's only, its route on the content side, so a delegate's call is the model's and refused; overtaken for withdrawal and the seen mark by row G44 (card TW62) |
| G21 | 0041, 0052 | what the Cedar export says of a declared opt-out | refine, stated by 0052 | 0041 decision 5 (agreement for what it models); 0052's amendment of card TW40: the export translates the policy, which holds no declared opt-out, and its decisions agree with the plane's only for writes no declared row covers |
| G22 | 0010, 0052 | is a person's declared opt-out erased with the person | refine, stated by 0052 | 0010 (the person scope erased at offboarding); 0052's amendment of card TW40: the rows naming the person are deleted in the report's transaction and counted, by the register of person-keyed side tables (`packages/core/src/side-tables.ts`) |
| G23 | 0038, 0052 | a declared opt-out without a schema change | agree | 0038's side tables beside the log; 0052's amendment of card TW40: migration 9, `consent_opt_outs`, no schema_version bump, each change a `gate` event with an existing op |
| G24 | 0034, 0060 | can an agent change its owner's grant | **contradict** | 0034 decision 8, "No MCP tool and no pi tool: an agent's actor is model-sourced and would always be refused"; 0060 decisions 3 and 4, `memory_grants` made by the authority actor, the owner with source `user`, behind a confirm token (decision 9) and attested delegated (decision 5); 0060's Supersedes line does not name 0034. Resolved: AM22 (card TW2, 2026-12-06); bounded by cards TW1, TW38 and TW3; pi has no grant tool |
| G25 | 0034, 0063 | grant a facet: one act, many grants, and no grant over text the plan did not show | refine, stated by 0034 | 0063 decision 11 (each grant its own event, no standing rule); 0034's amendment of card TW12 (2026-12-06): `Plane.changeGrants` may name the version it was planned on (`engram/grant/stale`), one judgement (`judgeGrantChange`) for the plan and the act, a fact filed later never granted |
| G26 | 0060, 0067 | may an agent confirm its person's guess | refine, stated by 0067 | 0060 decision 4 (a delegate makes governance acts as user); 0067 decisions 3 and 4: confirming is content, so card TW38's `actingSource` makes a delegated confirmation the model's and core refuses it (`engram/confirm/delegated`) unless `confirmation.delegated` is on; its route stands on the authority side only so the delegation reaches core stated and attested; overtaken by row G47 (card TW62) |
| G27 | 0021, 0063, 0067 | can a confirmed guess be shared though model content never carries a grant | refine, stated by 0067 | 0021 D4 and card E2.15's held-untrusted rule stay; 0063 decision 5; 0067 decisions 1 and 8: the statement is a new item with no lineage, `user`, grantable; the guess keeps its kind and stays refused every grant |
| G28 | 0063, 0067 | where the confirmation's link is kept | refine, stated by 0063 | 0063 decision 5 ("in a side table and in the event's reason"); its amendment of card TW8 and 0067 decision 5: a projection of the statement's own event (its provenance ref and reason), chained with it and redacted with the person; no side table |
| G29 | 0004, 0067 | does a confirmation defeat the content floor | agree | 0004's amendment of card TW61 (words are their first speaker's on an item and its lineage); 0067 decision 8: the statement's floor is its confirming version, no agent path reaches a grantable statement (the probe and the delegation invariant's generator 4) |
| G30 | 0047, 0069 | what a read reveals of an item its owner keeps back | refine, stated by 0069 | 0047 decision 2 (an id out of reach answers as an unknown id) and 0009 D5; 0069 decision 4: a withheld item is out of every other reader's reach, not a candidate, not counted in `filtered`, its id answered as unknown, so a colleague's answer is the one for an item never shared with it |
| G31 | 0060, 0069 | may an agent withhold, pause, release or resume for its person | refine, stated by 0069 | 0060 decision 4 (a governance act a delegate makes as user); 0069 decision 7: withholding and pausing narrow who reads, a delegate makes them with an end within 30 days, never sensitive; releasing and resuming are the person's only, their routes on the content side, a seventh act in 0065 decision 8; overtaken for release and resume by row G45 (card TW62) |
| G32 | 0041, 0069 | what the Cedar export says of a withhold | refine, stated by 0069 | 0041 decision 5 (agreement for what it models); 0069 consequences: the export translates the policy, which holds no withhold, and its decisions agree with the plane's only for reads no withhold covers |
| G33 | 0010, 0069 | is a person's withhold erased with the person | refine, stated by 0069 | 0010 (the person scope erased at offboarding); 0069 decision 1: the rows naming the person are deleted in the report's transaction and counted, by the register of person-keyed side tables |
| G34 | 0038, 0069 | a withhold without a schema change | agree | 0038's side tables beside the log; 0069 decisions 1 and 6: migration 10, `withholds`, no schema_version bump, each change a `gate` event with an existing op |
| G35 | 0034, 0063 | is an item's owner shown who read it through a grant | refine, stated by 0034 and 0063 | 0034 decision 9 and card RD1's amendment (the owner is shown every grant); 0063 decision 10; 0034's amendment of card TW14 (2026-12-08): the owner is shown each read by another actor that returned the item through a grant, and each ask of the owner's twin, with who, how verified, when, the item as read and the grant, as a projection (`disclosures`); a co-member's membership read is not shown; a read before a handover is nobody's after it; the owner alone sees the record; 0063's own amendment of card TW14 (2026-12-08) names the narrowing of decision 10 and points here |
| G36 | 0060, 0053 | may an agent answer, grant for or decline a question asked of its person | refine, stated by 0053 | 0060 decision 4 (a governance act a delegate makes as the person, attested as delegated); 0053's amendment of card TW16: answering, granting and declining a question are the person's own acts, refused to a delegated act (`engram/ask/delegated`) and to any source but user (`engram/ask/source`), as 0069 decision 7 made lifting a withhold the person's only; the delegation invariant's generator 7 holds it; overtaken by row G46 (card TW62) |
| G37 | 0034, 0063, 0053 | an answer by grant, and the question never granted | agree | 0034 decisions 2 and 3 (a grant change is the owner's, user-sourced, through `grantDefect`); 0063 decision 4 (`external` content is never granted); 0053's amendment of card TW16: an answer by grant is `Plane.changeGrants`, a note answer carries its grant through the write gate, and the question itself, of kind `external`, takes none (`engram/grant/held-untrusted`) |
| G38 | 0004, 0063, 0068 | may a twin's prose answer be shared | agree | 0004 decision D4 (model content carries no grants); 0063 decision 7 and its amendment of card TW17 (2026-12-09): the answer given is recorded as `model` content in the person's own scope whoever submits it, so a grant change on it is refused (`engram/write/grant`) and the person's own rewrite carrying a grant too (`engram/grant/held-untrusted`, card E2.15); the asker is given the labelled text, never the item (card TW18 builds on it) |
| G39 | 0060, 0070 | may an agent lock, unlock or mark seen its person's voice | refine, stated by 0070 | 0060 decision 4 (a governance act a delegate makes as the person, attested as delegated); 0070 decision 6, under the lead's words of 2026-12-09: the lock's acts are completable by a delegated agent, a confirm token over MCP, the event attested as delegated, the change marked as the agent's and a notice until seen; a model-sourced act is refused (`engram/twin/voice/lock-source`) |
| G40 | 0063, 0070 | what "never read by an employer" means for a voice the person confirmed and could grant | refine, stated by 0070 | 0063 decision 13; 0070 decision 4 and 0063's amendment of 2026-12-09: no route reads a voice for anyone but its person, a voice never leaves its owner's person scope, a learned voice is never granted, a confirmed one is granted only by the person's consent (0034) and shares its text, never its use |
| G41 | 0038, 0070 | a voice lock without a schema change | agree | 0038's side tables beside the log; 0070 decision 5: migration 12, `voice_locks`, registered for erasure, each change a `gate` event with an existing op, no schema_version bump |
| G42 | 0067, 0070 | confirming a learned voice | agree | 0067 decisions 1 to 3 (the person's own act, through the keyed write for a profile fact, a delegated act refused unless `confirmation.delegated` is on); 0070 decision 2: a learned voice is a profile fact and is confirmed by 0067's route as it stands, whose opening to a delegated agent is card TW62's |
| G43 | 0063, 0065, 0071 | are the eight person acts exceptions an agent cannot finish alone | refine, stated by 0071 | 0063 decision 5 (four acts) and 0065 decision 8 with its amendments of cards TW40, TW11 and TW16 (a fifth to an eighth); 0071 decision 1, on the lead's words of 2026-12-09, opens each to an agent under delegated authority through its MCP tool, with a plan core checks, the `delegated` attestation and the reason's clause, a notice until seen and the client's form elicitation where supported; the content actor, a model key and `--authority model` still refused; both earlier records carry an amendment of 2026-12-09 naming 0071 |
| G44 | 0052, 0071 | may an agent withdraw its person's opt-out, mark a declaration seen, or declare beyond 30 days | refine, stated by 0052 | 0052's amendment of card TW40 (withdrawal and the seen mark the person's only, their routes on the content side; `engram/consent/agent-bound`); its amendment of card TW62 and 0071 decisions 1, 2 and 9: both routes on the authority side, each act on a plan with the clause and a notice; beyond 30 days a person act on a plan; `engram/consent/owner` still refuses the content actor and a model key |
| G45 | 0069, 0071 | may an agent release a withhold, resume, or withhold beyond its bound | refine, stated by 0069 | 0069 decision 7 (lifting the person's alone; `engram/withhold/agent-bound`); its amendment of card TW62 and 0071 decisions 1 and 2: POST /withhold/release and /resume on the authority side, each act on a plan with the clause and a notice; beyond 30 days or `sensitive` a person act on a plan; the events still name no item and no scope |
| G46 | 0053, 0071 | may an agent answer, grant for or decline a question asked of its person | refine, stated by 0053 | 0053's amendment of card TW16 (`engram/ask/delegated`); its amendment of card TW62 and 0071 decisions 1 and 10: answered and declined on a plan naming the question's version and the note's hash or the granted item and its version, `engram/ask/delegated` no longer emitted, the question's words labelled untrusted third-party content inside the memory tag; `engram/ask/source` unchanged |
| G47 | 0067, 0071 | may an agent confirm its person's guess | refine, stated by 0067 | 0067 decisions 3, 4, 6 and 8 (refused unless `confirmation.delegated: on`; the tool answered that the person confirms); its amendment of card TW62 and 0071 decision 8: open unless the option is `off`, on a plan naming the guess at its version (`engram/delegated/plan`, `engram/delegated/stale`), the clause and a notice; card TW8's reason words still read; supersedes row G26's reading |
| G48 | 0060, 0053 | may an agent release, edit or decline an answer its own session composed and a mark held | refine, stated by 0053 | 0060 decision 4 (a governance act a delegate makes as the person, attested as delegated); 0053's amendment of card TW18 (2026-12-09): on the lead's rule of 2026-12-09 it may, under a confirm token whose plan names the held answer and its version, attested `delegated`, its edit recorded `model` and its release no word above `model`, each act one notice on card TW62's list (ADR 0071) for the person; the content actor is refused (`engram/hold/source`). Unlike G36's question, which card TW62 opens; the delegation invariant's hold generator holds it |
| G49 | 0034, 0072 | a label change as the owner's governed write | refine, stated by 0072 | 0034 decisions 1 and 6 (a grant change is one update event, a new version in place, the owner's); 0072 decision 12: a label change takes the same shape, a raise by any actor who may read the item and a lower only by the owner acting as `user` or a reviewer through the queue; card GV11 builds it, planned, not built |
| G50 | 0071, 0073 | may an agent set a label override or widen a grant when the client cannot ask the person | refine, stated by 0073 | 0071 decision 7 (a client that cannot be asked does not stop a person act); 0073 decision 1: for an override and a grant widening it does, and the plane requires the recorded acceptance; no write and no model sets an override; card GV11 writes the amendment to 0071, planned |

### R. Reads and what a read reveals

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| R1 | 0009, 0047 | a by-id read reveals no more than a read | refine, stated | 0047 Supersedes line; 0009 amendment pointer |
| R2 | 0009, 0027 | another actor's explain answers as an unknown id (404) | agree | both amendments of card RD2, 2026-12-01, name each other (both accepted 2026-12-01 (question 1)) |
| R3 | 0047, 0042 | the source of a framework kit's writes on a credentialed server | **contradict** | 0047 decision 6, "sets its source to `model`, whatever it said"; 0042 decision 4, "a source sent in the request is ignored. The actor the plane sees carries the mapping's `source`". Both are the lead's own answers of 2026-11-25. Resolved by the lead's answer of 2026-12-01, "Kit refuses non-model keys": amendments to ADRs 0047 and 0042; code finding F2, card KITSRC |
| R4 | 0047, 0034 | lineage ids shown only where the by-id rule would let the actor ask | refine, plain | card RD1's rule is in `docs/log/2026-11-25-rd1-decision-lineage-dropped-by-id-rule.md` and `packages/core/src/visible.ts`, in no ADR text |
| R5 | 0005, 0026 | a promotion retires the superseded source | refine, stated by 0026 | 0026 cites 0005 D1 |
| R6 | 0005, 0025 | ttl never touches `valid_to` | agree | 0025 decision |
| R7 | 0005, 0027 | the access clock is the server's and never before the log's head | agree | both amendments of card RV5; item 19 |
| R8 | 0027, 0057 | a write moving an item out of a scope is on that scope's timeline, shown as a move out under a fixed rule id; the scope diff counts it | refine, stated | 0027 amendment of 2026-12-03 (card E8.10, V2-7); 0057 decision 3 and Consequences |
| R9 | 0009, 0047 | does a read count an item reached only through a grant that does not admit it | refine, stated by 0047 | 0009 decision D5; 0047's by-id rule, extended by its amendment of card TW6 (2026-12-05) to a narrowed read (`ReadQuery.within`); a plain read counts as before |
| R10 | 0005, 0063 | does a person's keyed write close a profile fact's predecessor without a plan | refine, stated by 0005 | 0005 amendment of card TW7 (2026-12-05): the owner's user-sourced keyed write is the acceptance of card L6's close, review cases write nothing; 0063 amendment of card TW7, decision 11 read with keys |
| R11 | 0047, 0063, 0068 | does a twin's ask tell the asker that a person exists by what it counts | refine, stated by 0068 | 0047 decision 2 and its amendments of cards TW6 and TW13: a read narrowed to what the filter admits counts nothing it does not return; 0063 decision 8; 0068 decisions 3 and 4: one refusal, the same words, shape and read event as the asker is shown it for not shared, nothing that matches and no such person; the logged reason names the person asked, for the owner's record (card TW14), and the asker is shown it without that clause |
| R12 | 0009, 0047, 0063 | may anyone but a read's maker see the read | refine, stated by 0047 | 0009 D5 and 0047 decision 4 (a read is shown to its maker only); 0063 decision 10; 0047's amendment of card TW14 (2026-12-08): the timeline is unchanged, and the owner of items a read returned is given a second, narrower view (`readShownToOwner`): its reader, time, verification and the owner's items with their rules, never its reason, counts, other items, scores, ranks or question |
| R13 | 0063, 0068, 0053 | does a question sent to a person tell the asker that the person exists | agree | 0063 decision 8 and 0068 decision 4 (no oracle for a person); 0053's amendment of card TW16: the ask's gate reads only the policy, the question and the asker's own open questions, so an ask of a person the log never held answers the asker as one of a live person who exists, and an expiry reads the same recorded or not (`packages/core/test/unit/plane/ask-owner.test.ts`, the leak suite's routed case); not after the person is offboarded, when the asker's list shows the question closed and, under shred, a new ask is refused (left to card TW28) |
| R14 | 0063, 0068, 0047 | does a twin's prose answer read as the asker | agree | 0068 decision 1 and 0063 decision 6 (an ask is one read as the verified asker); 0063's amendment of card TW17 (2026-12-09): the responder composes from the items the asker's own ask returned, read from the log in the person's own context, each kept only while it still stands for the asker, and appends no read under anyone's id; any read id that is no ask of the caller's twin by another is answered alike (0047 decision 2) |
| R15 | 0047, 0063, 0070 | what a voice read reveals | refine, stated by 0070 | 0047 decision 2 (an id out of reach answers as unknown); 0070 decision 4: `/twin/voice`, `/prompt` and `/label` take no person and answer only the actor's own voice, from its own person context; anyone else is answered false and nothing is read, so no reader learns whether another person has a voice |
| R16 | 0063, 0047, 0053 | does a released answer tell its asker more than the ask returned | agree | 0063 decisions 6, 7 and 10; 0047 (no oracle for an item); 0053's amendment of card TW18: the release is checked again against the ask's evidence as it stands (`engram/hold/evidence`), the asker receives a copy of the text and never the item, its id, the owner's reason or the marks, a decline or an expiry gives the one refusal in one shape (timed at the hold, naming no event), an agent's release is labelled as the agent's and never as the person's review (`review_by: "agent"`), and a pending hold gives nothing (`packages/core/test/unit/plane/answer-hold.test.ts`, the leak suite's held-path block) |
| R17 | 0009, 0072 | a ranking a deadline cuts short | refine, stated by 0072 | 0009 (every returned item carries its score components, rank and admitting rule); 0072 decisions 4 and 11: under a deadline only ranking stops, every item returned is explained as before, and the read event records that the ranking was cut and why (`complete: false`); card GV7, planned |
| R18 | 0047, 0072 | the guard's time and counts reveal nothing out of reach | refine, stated by 0072 | 0047 decision 2 (an id out of reach answers as an unknown id) and 0009 D5; 0072 decision 11: the guard's time and counts depend only on what the asker can reach and is cleared for; cards GV3 and GV8 keep the read event's out-of-reach count from a counter rather than a scan, planned |
| R19 | 0069, 0072 | one sensitivity vocabulary for a withhold and an item's label | agree | 0069 (a withhold names one of WeClone's four levels, `SensitivityLevel`); 0072 decision 12 reuses the same four levels for an item's label and a reader's clearance; a withhold and a label are judged apart, both after the read filter admits |
| R20 | 0047, 0073 | what a response reveals beyond its items | refine, stated by 0047 | 0047 decisions 1 and 2 (an id out of reach answers as unknown); 0073 decision 3: two logs that agree on what the asker may read answer alike on every route outside a declared list of fields, the guard's response carrying no dense `seq`, sync position or chain head; 0047's amendment of card GV31 (2026-12-14): the declared list (`packages/server/src/disclosure.ts`) is part of the contract, the property is the fourteenth of `make test-invariants`, and the option `responses.noninterference` removes what changes no decision |
| R21 | 0072, 0073 | what a deadline bounds, and what it may change | refine, stated by 0073 | 0072 decisions 4 and 11 (only ranking stops; a subset under a deadline); 0073 decision 5: the whole call but the record's final sync and a store's own fetch, within a stated tolerance; admission does not depend on the deadline, the returned list may; card GV7, planned |
| R22 | 0009, 0073 | a guard's result cap and explanation rows | refine, stated by 0073 | 0009 (every returned item explained); 0073 decision 6: a top-k cap, default 10, proposed, and explanation rows only for what is returned; card GV1, planned |
| R23 | 0072, 0073 | what a clearance reaches | refine, stated by 0073 | 0072 decision 12 (a clearance per reader and purpose, the highest level reached); 0073 decision 30 (its amendment of 2026-12-13): per group, purpose and category, reaching nothing in a category it does not name; an item is admitted when the clearance in its category is at least its level; card GV10, planned |

### E. Erasure and offboarding

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| E1 | 0010, 0021 | offboarding, deferred by 0021, built by card E9.7 | refine, stated | 0021 amendment of cards E9.2 and E9.7 points to 0010 |
| E2 | 0010, 0051 | shredding adds to redaction, replaces nothing | refine, stated by 0051 | 0051 Supersedes line |
| E3 | 0038, 0051 | erasure by key destruction, "a separate later decision" | refine, stated by 0051 | 0038 decision 9; 0051 builds on 0038 |
| E4 | 0021, 0051 | role scopes hold no data key | agree | 0051 decision 1 |
| E5 | 0010, 0007 | which rule names a refused write under an erased id | **contradict** | 0010 sub-bullet of card RD2, `engram/write/erased` "only to a member"; 0007 amendment of card RD2, "Unchanged: the refusals decided again under the lock at the commit ... keep `engram/write/erased`". Resolved: AM5 |
| E6 | 0039, 0051 | the digest key is wrapped under 0051's provider | refine, stated by 0039 | 0039 amendment of 2026-12-01 |
| E7 | 0043, 0051 | a span that left the machine cannot be erased | agree | 0043 Consequences |
| E8 | 0010, 0038 | "the one rewrite of the append-only log" against migrations that rewrote bodies | **contradict** (literal) | 0010 amendment of card E9.7; 0038 decision 6; 0025 schema version 1 amendment. Resolved: AM7 |
| E9 | 0010, 0040 | eviction and erasure under trust floors | agree | 0040 decision 2 |
| E10 | 0010, 0053 | is a question erased with its asker | refine, stated by 0053 | 0010 (the person scope erased at offboarding); 0053's amendment of card TW16: a question is an item in the asked person's scope, erased with it, and with its asker too, whose offboarding erases every question it asked wherever it stands, its log copies redacted; card TW29 generalises erasure of what was derived |
| E11 | 0010, 0053 | are review-first marks erased with the person and with the asker they name | agree | 0010 (erasure at offboarding); 0053's amendment of card TW18: `review_marks` is registered in the person-keyed side tables, so an offboarding deletes every row naming the person as owner, setter or asker (`packages/core/test/unit/plane/answer-hold.test.ts`) |
| E12 | 0051, 0072 | which logs may be archived | refine, stated by 0072 | 0051 (destroying a person scope's data key makes its sealed content unreadable in every copy); 0072 decision 13: a sealed segment is never rewritten, so a log is archived only under `erasure.mode: shred`; card GV18 refuses to seal otherwise, planned |
| E13 | 0010, 0072 | redaction reaches every stored event | agree | 0010 and AM7 (redaction is the one run-time rewrite of the log); 0072 decision 13: under redaction no segment is sealed or archived, so every event stays where the rewrite reaches it |
| E14 | 0072, 0073 | what may be compressed under redaction | refine, stated by 0073 | 0072 decision 13 (a log archived only under shred); 0073 decision 11: read events carry no content and are rolled up and compressed under any erasure mode, content segments only under shred; card GV18 wrote the amendment to 0038 (2026-12-23) |
| E15 | 0002, 0051 | an item's label under shred | refine, stated by 0051 | 0002's amendment of card GV9 (a label is erased with its item); 0051's amendment of 2026-12-23: the label is not sealed in the log, so copies taken before the erasure keep it, reached only by the live log's redaction; the report names it, and the receipt adds a limit of its own only when the offboarding erased a labelled item, keeping every earlier line byte for byte since its verifier rebuilds the list; a sealing store seals it with the content (`packages/core/src/crypto/sealed.ts` sealForStore) (`packages/core/src/plane/offboard.ts`, `packages/core/src/receipt.ts`) |
| E16 | 0010, 0038 | an erased item's explanation rows in a rollup file | refine, stated by 0038 | 0010 (an offboarding removes an erased item's explanation rows from the log, `plane/offboard.ts`, and the receipt's log check finds none there); 0038's amendment of 2026-12-23 (card GV18, as its review corrected it): rows a rollup moved before the erasure stay in its file, which no erasure reaches; the receipt names such files in `cannot_prove` and `verify-receipt` recomputes the entry; 0051's list of what is not protected carries the line |
| E17 | 0010, 0038 | an erased item in a projection snapshot | refine, stated by 0038 | 0010 (an offboarding removes an erased item from the projection, and the residue check finds none there); 0038's amendment of 2026-12-24 (card GV19): a cut saves the projection as a snapshot its boundary commits to, an offboarding that erases deletes every snapshot in its transaction, and the residue check reads the snapshot table decompressed |

### L. The log and its chain

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| L1 | 0003, 0024 | the Db contract and the Postgres swap | refine, stated both ways | 0003 card E1.1 amendment; 0024 Supersedes line |
| L2 | 0003, 0038 | a chain beside the append-only log | refine, stated both ways | 0003 amendment of 2026-11-21; 0038 Supersedes line |
| L3 | 0003, 0053 | the approval queue is a projection | agree | 0053 decision 1 |
| L4 | 0003, 0051 | `data_keys` is a side table, not a projection | agree | 0051 decision 1 |
| L5 | 0024, 0007 | are writers on one SQLite file serialised | **contradict** | 0024 last paragraph, "on one SQLite file it still is not, and ADR 0007 keeps saying so"; 0007 amendment of card E2.6 (lock across handles). Resolved: AM6; card E2.6's amendment accepted 2026-12-01 (question 1) |
| L6 | 0038, 0042 | chain version 2 digests attestations | refine, stated by 0038 | 0038 amendment of card E1.9 (accepted 2026-12-01 (question 1)) |
| L7 | 0024, 0038 | the chain on both backends | agree | 0038 decision 1 |
| L8 | 0024, 0051 | one migration list for both backends | agree | 0051 Supersedes line |
| L9 | 0038, 0072 | a chain cut into sealed segments | refine, stated by 0072 | 0038 (a side-table chain over a content-free skeleton, signed checkpoints); 0072 decision 13 and Consequences: a segment is sealed by a signed checkpoint and verified across segments; card GV18 writes the amendment to 0038 and bumps the chain version, planned |
| L10 | 0024, 0072 | one writer per log, and where a read is served | refine, stated by 0072 | 0024 (one synchronous contract; `pg_advisory_xact_lock` on Postgres); 0072 decision 14: a served log has one writer, the server holding its writer lease, a second server refused, on SQLite and a managed Postgres; local handles without a server keep card E2.6's cross-handle lock (ADR 0007's amendment); a read served only at the log's head; card GV21 wrote the amendment to 0024 (2026-12-25: `db/lease.ts`, a fencing epoch checked by every transaction, a replica refused at open and at each reconnection) |
| L11 | 0003, 0072 | every cache rebuilt from events alone | agree | 0003 (every projection has a rebuild and a test that rebuild equals incremental); 0072 decision 7 holds snapshots, indexes and counters to the same rule, keyed by the log's head |
| L12 | 0024, 0073 | a read snapshot in the Db contract | refine, stated by 0073 | 0024 (one synchronous contract with transactions only); 0073 decision 9: a read-snapshot primitive on a second connection, so a decision is made outside the write lock; card GV6 wrote the amendment to 0024 (2026-12-24: `Db.snapshot`, a second connection per backend, `transaction` unchanged) |
| L13 | 0072, 0073 | what a cache is keyed by | refine, stated by 0073 | 0072 decision 7 (the log's head, or the last event that can change what it holds); 0073 decision 10: the reach epoch, never the head, which every read moves; row L11's "keyed by the log's head" is read so |
| L14 | 0002, 0038 | the label as a committed part of the skeleton | refine, stated by 0038 | 0002's amendment of card GV9 (an item's `sensitivity` and `category`, erased with it); 0038 decision 2 and its amendment of 2026-12-23: both committed only when held (`LABEL_PARTS`, `packages/core/src/log/chain.ts`), so an unlabelled skeleton and the chain version are unchanged; verify admits an entry-named label part on an erased body only under a chained manifest |

### T. Retention

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| T1 | 0010, 0025 | the mechanism of "retention never deletes" | refine, stated both ways | 0010 card E2.4 amendment; 0025 Supersedes line |
| T2 | 0025, 0040 | the eviction order under a trust floor | refine, stated both ways | 0040 Supersedes line; 0025 item 51 note |
| T3 | 0010, 0053 | a refused request retires its candidate | agree | 0053 decision 5 |
| T4 | 0010, 0050 | a drift-retired procedure is kept | agree | 0050 decision 2 |
| T5 | 0018, 0025 | the merging form for retired content | agree | 0018 P5-12 |
| T6 | 0025, 0032 | the simulator's utility proxy | agree | 0032 cites 0025 |

### P. Provenance and trust

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| P1 | 0004, 0026 | model content cannot leave the person scope | refine, stated by 0026 | 0026 "narrows ADR 0004" |
| P2 | 0004, 0040 | the floor for an unattested write | refine, stated both ways | 0040 Supersedes line; 0004 item 51 |
| P3 | 0040, 0042 | the floor's HTTP limit closed by verified actors | refine, stated by 0042 | 0042 Supersedes line ("completes ADR 0040's floor") |
| P4 | 0026, 0040 | one trust order, `external` last | agree | `TRUST_ORDER` in `packages/core/src/policy/promotion.ts` |
| P5 | 0029, 0004 | each MEM-INV-Bench channel maps to a kind | agree | 0029 amendments |
| P6 | 0004, 0047 | the kit's source follows D4 | agree | 0047 decision 6 cites D4 |
| P7 | 0004, 0063 | is content adoption found the person's own when exported | refine, stated by 0063 | 0004 amendment of card RV4: adoption records a record at `import` at most, the store's owner as its actor; 0063 amendment of card TW31, 2026-12-05: an export classes it `adopted`, never `provided`, until the person writes it through the plane or accepts it, from the log and not from the kind |
| P8 | 0021, 0063 | does a person's correction of a model's guess inherit the guess's taint through lineage | refine, stated by 0063 | 0021 decision D4 and card E2.15's held-untrusted rule, unchanged; 0063 amendment of card TW7 (2026-12-05): the keyed write closes an untrusted predecessor with no lineage link, the link in both events' reasons, so the correction stays grantable and the guess never is |
| P9 | 0004, 0063 | does the person's re-save of her agent's text under its id make it hers | refine, stated by 0004 and 0063 | 0004 D4, the writer's source sets the kind; 0063 decision 5, only the person's confirmation, a new item, makes a guess hers; both amendments of card TW61, 2026-12-05: content an item already held keeps the least trusted kind recorded for it, so the re-save stays `model` |
| P10 | 0004, 0025 | one reading of "the same content" for trust | agree | 0025's retired-content rule and 0004's amendment of card TW61 both compare the merging form (`contentHash`), the direction that blocks or lowers more |
| P11 | 0040, 0072 | may a less trusted source raise a more trusted item's label | refine, stated by 0072 | 0040 decision 2 (a less trusted source never changes or removes a more trusted active item, under the trust options); 0072 decisions 3 and 12: a raise only narrows who reads, so it is no change of content the shield guards; card GV11 writes the amendment to 0040; the trust options stay off in every registered preset, planned |
| P12 | 0040, 0073 | may a less trusted source move an item's category | refine, stated by 0073 | 0040 decision 2 (a less trusted source never changes a more trusted active item, under the trust options); 0073 decisions 1 and 30: a move that narrows who reads is a raise and no change of content, one that widens is an override; card GV11's amendment to 0040 covers both, planned |

### W. The write gate and content guards

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| W1 | 0007, 0039 | a stage that looks at content | refine, stated both ways | 0039 Supersedes line; 0007 item 50 |
| W2 | 0007, 0040 | floors in the gate's order | refine, stated | 0007 item 51 |
| W3 | 0039, 0053 | a held write opens a request | agree | 0053 decision 2 |
| W4 | 0007, 0047 | an id out of reach answers as unknown | agree | 0007 amendment of card RD2; 0047 decision 1 |
| W5 | 0039, 0049 | who releases a guard's hold | refine, stated by 0049 | 0049 decision 5 |
| W6 | 0039, 0072 | a content guard's match raises a label as well as holding a write | refine, stated by 0072 | 0039 (deterministic detectors at the gate, off by default); 0072 decision 12: the secret, personal-data and identifier packs also raise an item's sensitivity at write, behind an option absent from every registered preset; card GV11, planned |

### M. Promotion and review

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| M1 | 0011, 0026 | the promotion mechanism | refine, stated | 0026 Supersedes line |
| M2 | 0026, 0049 | the owner as reviewer in a person scope | refine, stated both ways | 0049 Supersedes line; 0026 pointer |
| M3 | 0026, 0046 | the validation record as a Plane argument | refine, stated by 0046 | 0046 Supersedes line |
| M4 | 0049, 0053 | the `owner` route | refine, stated by 0053 | 0053 decision 7 |
| M5 | 0042, 0049 | an agent's key never accepts | refine, stated by 0042 and 0049 (judged again by card TW2, 2026-12-06; agree before) | 0049 decision 3 and Consequences, "a key held for the agent cannot accept by sending `user`"; 0042 decision 4. A model key still never accepts; a delegate key (0060 decision 5) accepts as the owner, its governance acts `user` and attested delegated: 0042's amendments of card TW38 (AM19) and card TW2 (AM24), 0049's of card TW2 (AM23) |
| M6 | 0049 and 0026, 0053 | the owner's own release of a procedure's hold | **contradict** (unstated widening) | 0049 decision 2, "A procedural candidate is not either"; 0026 pointer, "for one place only"; 0053 decision 7, "card D5's own release of a procedure". Resolved: AM4 |
| M7 | 0040, 0049 | floors still apply after acceptance | agree | 0049 decision 4 |
| M8 | 0042, 0046 | no surface exposes `replay` | refine, stated by 0046 (judged again by card TW2, 2026-12-06; agree before) | 0046 decision 7; its amendment of card E9.6 (2026-12-03): `POST /procedures/check` and `/procedures/admit` take a replay from an actor 0042 verified, never under the waiver; its amendment of card E8.18 (2026-12-04): the MCP agent profile's `memory_procedure_check` and `memory_procedure_admit` carry one as the delegate; the CLI and the pi extension carry none |
| M9 | 0049, 0062, 0071 | the limits of a delegated acceptance once an agent may import or mint a key as the person | refine, stated by 0049 | 0049's amendment of card TW2 ("Card TW1: an agent's import is `model`"; "Card TW38: a key an agent session makes never outranks the agent"); its amendment of card TW62: both hold for what the session makes for itself; an import or key made `as_person` is the person's, attested `delegated`, named with its plan and a notice until seen; the acceptance itself unchanged (0071 decision 2) |
| M10 | 0026, 0072 | who is the reviewer that lowers a label | agree | 0026 (a reviewer is a user-sourced member of the target); 0072 decision 12: a lower by anyone but the owner acting as `user` goes through the approval queue to such a reviewer |

### Q. Approvals

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| Q1 | 0026, 0053 | the queue holds gate asks and held writes | refine, stated by 0053 | 0053 Supersedes line |
| Q2 | 0002, 0053 | the approval block is an additive optional policy field | agree | 0002 D2 |
| Q3 | 0052, 0053 | does a refusal record the policy's version | **contradict** | 0052 decision 1, "records which policy and version decided"; 0053 decision 11, "Events record no policy version". Resolved: AM2 |
| Q4 | 0053, 0063 | how an asked question reaches the owner's queue, and what closes it | refine, stated by 0053 | 0063 decision 8 ("an asked question lands in the owner's approval queue"); 0053's amendment of card TW16: a candidate of kind `external` in the person's scope, opened by its own path under `engram/ask/open` (decision 2), closed as `answered` by the owner's granted note or grant, `denied` by a decline, `expired` by the sweep, never by a promotion (decision 3) |
| Q5 | 0049, 0053 | who decides a question asked of a person | refine, stated by 0053 | 0053 decision 7 (`owner` decides alone only ADR 0049's acceptance and card D5's release); its amendment of card TW16 widens it for questions and nothing else: the owner answers or declines one alone, ADR 0026's reviewer rule not asked, anyone else refused as for an unknown id |
| Q6 | 0053, 0072 | disputed and proposed labels in the approval queue | refine, stated by 0072 | 0053 (the queue is a projection over the log); 0072 decision 12 and Consequences: a lower asked by anyone but the owner, and a model's proposed raise, are listed there for a reviewer; card GV13 writes the amendment to 0053, planned |

### I. Identity and attestation

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| I1 | 0027, 0042 | loopback only and a self-asserted actor, until authentication | refine, stated by 0042 | 0042 Supersedes line |
| I2 | 0022, 0042 | MCP identity at launch, "authenticate nothing" | refine, stated through 0027 decision 4, which 0042 amends | 0022 decision; 0042 decision 4 keeps MCP at `model` (its content calls; its governance calls under delegated authority are the launch principal's with source `user`, pair I11) |
| I3 | 0006, 0026 | "the caller cannot" set its source | refine, stated by 0026 | 0026 P5-2 names 0006 |
| I4 | 0022, 0027, 0042 | every MCP call is source `model` | refine, stated by 0022 and 0042 (judged again by card TW2, 2026-12-06; agree before) | 0042 decision 4; 0027 decision 5. Since 0060 every content call is `model` and, under delegated authority, every governance call the launch principal's with source `user`: 0022's amendment of card E8.18 (2026-12-04) and 0042's of card TW2 (AM24) |
| I5 | 0002, 0042 | attestations in a side table, no schema change | agree | 0042 decision 8 |
| I6 | 0042, 0060 | the source of a delegate key's content act | **contradict** | 0042 decision 4, the actor carries the mapping's source; 0060 decision 4, content the model writes is never the person's word, and decision 5 makes the delegate key the authority actor's. Resolved: AM19 and AM21 (card TW38, 2026-12-05) |
| I7 | 0060, 0062 | can a key an agent makes outrank its content actor | **contradict** | 0062 decisions 8 and 10, a key for the import actor of source `import`; 0060 decision 4, the agent's content is `model`. Resolved: AM20 (card TW38, 2026-12-05); widened for `as_person` by row I16 (card TW62) |
| I8 | 0042, 0066 | who may read an attestation row | refine, stated by 0066 | 0042 decision 8 records the rows and names no reader; 0066 decisions 1 to 4: a row is shown only beside an event `visibleEvents` shows, its issuer and subject to the credential's own actor only, never to a self-asserted viewer |
| I9 | 0060, 0066 | an auditor tells a delegated act from a person's by the row | refine, stated by 0066 | 0060 decision 5, "a route that shows the attestation rows is a backlog row"; 0066 decision 7 is that route, with the CLI, the MCP tool, the inspector and the terminal interface; the source of a delegated act follows 0060 decision 4 and AM21 |
| I10 | 0009, 0047, 0066 | a read is shown only to its maker | agree | 0009 D5; 0047 decision 4; 0066 decision 4 withholds an adoption a read made from anyone but its reader; on the timeline still, since card TW14 gives the owner a second view of a read apart from it (R12) |
| I11 | 0042, 0060 | is every MCP tool call the agent's, with source `model` | **contradict** | 0042 decision 4, "The MCP surface keeps ADR 0027 decision 5: every tool call is the agent's, with source `model`"; 0060 decision 4, governance acts by the authority actor with source `user`, in process and over `--server` with `ENGRAM_AUTHORITY_TOKEN`; 0060's Supersedes line names 0042 for verified actors and attestation only. Resolved: AM24 (card TW2, 2026-12-06); 0022 already carried card E8.18's amendment |
| I12 | 0042, 0046, 0068 | may a self-asserted actor ask a twin | refine, stated by 0068 | 0042's waiver takes actors as they assert themselves; 0046 decision 7 and its amendments refuse a replay there; 0068 decision 7 refuses an ask there too (403 `unverified_actor`, the MCP tool's deny), and takes the CLI in process and stdio MCP's launch actor as the replay rule does |
| I13 | 0063, 0066 | how a reader was verified, shown to the owner of what it read | refine, stated by 0034 | 0066 decisions 3 to 5 (the method and surface to a viewer of the event; issuer and subject of the viewer's own credential only); 0063 decision 10 ("how they were verified"); 0034's amendment of card TW14: the owner is shown the reader's method, surface and source (`verificationOf`), never its key id, issuer or subject, and `unattested` for a read made in process |
| I14 | 0042, 0068, 0053 | may a self-asserted actor send a question to a person | refine, stated by 0053 | 0042's waiver; 0068 decision 7 refuses a self-asserted ask of a twin; 0053's amendment of card TW16 refuses a self-asserted question too (403 `unverified_actor`, `UNVERIFIED.askPerson`), since the person sees it as the asker's and answers with a grant to the asker |
| I15 | 0066, 0042 | who is shown a token's `act` claim | refine, stated by 0066 | 0066 decision 3 gives the issuer and subject only to the credential's own actor, never to a self-asserted, model-sourced or delegate viewer; card TW34's amendment of 0066 and 0042 (as the fix pass of PR #298 narrowed it) gates `act` apart: every viewer shown the row attested sees it but one the surface marks self-asserted (`acts: selfAsserted !== true`, `POST /events/attestations` and `POST /twin/disclosures`), so the MCP's model-sourced content actor reads it through `memory_events`; decision 3 is unchanged for the issuer and subject; the recorded form holds only `iss` and `sub` names checked free of control, format and separator characters (`packages/server/src/auth.ts` `identifier`) |
| I16 | 0062, 0071 | may an agent session import as the person or make a key that outranks it | refine, stated by 0062 | 0062's amendments of cards TW1 and TW38 (the import's rows `model`; no import key, no undelegated user key); its amendment of card TW62 and 0071 decision 1: with `as_person`, POST /items/import writes as `import:<person>` at `import` and POST /keys/record records the key (`engram/key/minted`, `engram/key/owner`), each on a plan the tool words, attested `delegated` with the clause and a notice; a key the plane does not record is revoked; supersedes row I7's reading for `as_person` |
| I17 | 0060, 0066, 0071 | how an auditor and the person tell an agent's person act from the person's own | refine, stated by 0060 | 0060 decision 5 (the `delegated` attestation) and 0066 (shown beside the event); 0060's amendment of card TW62 and 0071 decisions 5 and 6: the attestation, a reason clause core writes naming the act as the agent's for its person with the plan, and a notice projected from the log; the person's own act carries neither clause nor notice, byte for byte as before |
| I18 | 0042, 0073 | may a token's claim add a membership | refine, stated by 0073 | 0042 decision 3 (no claim sets a membership); 0073 decision 17: a claim the operator's group map names may add the memberships the map names, never a source or a grant, each change a governance event; card GV33 writes the amendment to 0042, planned |
| I19 | 0042, 0073 | an assistant that serves many people | refine, stated by 0073 | 0042 and `bindActor` (a request's actor is its credential's); 0073 decision 18: token exchange on behalf of a person, the purpose bound to the credential; card GV42 writes the amendment to 0042, after gate D, planned |
| I20 | 0042, 0074 | who asks through a gateway under the waiver | refine, stated by 0074 | 0042 decision 5 (under `--insecure-loopback` the request's own actor is believed); 0074 decision 3: a chat request carries no actor, so the operator names the one asker with `--as`, and with credentials the credential is the asker, as 0042 has it |

### O. Policy options and presets

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| O1 | 0002, 0039 | an optional policy field, off by default | agree | 0002 D2; 0039 decision 1 |
| O2 | 0002, 0040 | the same for trust options | agree | 0040 decision 5 |
| O3 | 0002, 0051 | `erasure.mode` refused until built | agree | 0002 card E2.14 amendment; 0051 decision 10; built by card E9.13, which emptied `NOT_BUILT_YET` |
| O4 | 0034, 0040 | new options off in every registered preset | agree | 0034 amendment of card E2.21; 0040 decision 5 |
| O5 | 0008, 0018 | `near-duplicate-tier` is its own lint id, off in every preset | refine, plain | 0008 D2; 0018 card L5 note |
| O6 | 0050, 0053 | `procedures.drift` and the approval block off unless set | agree | 0050 decision 5; 0053 decision 9 |
| O7 | 0002, 0063 | the Twin plan's options (`confirmation`, `purposes`, `offboarding`, `procedures.person_content`) additive, optional, absent from every preset and profile, refused until built | agree | 0002 card TW39 amendment; 0063 decisions 5, 12 and 13; cards TW8, TW20, TW28 and TW42 build them |
| O8 | 0002, 0067, 0071 | what an absent `confirmation.delegated` means | refine, stated by 0067 | 0002's card TW39 amendment (the option additive, absent from every preset) and 0067 decision 4 (absent was closed); 0067's amendment of card TW62 and 0071 decision 8: absent and `on` open, `off` closes; no registered preset or `twin.yaml` names it, so no byte moves, while their behaviour under a delegated confirmation changes from a refusal to an act; the only Twin option whose absence opens rather than closes |
| O9 | 0002, 0072 | an item field's `schema_version` bump while the policy shares the version | refine, stated by 0072 | 0002 decision D2 (the policy shares `SCHEMA_VERSION`; C3 and C4 hash it into their prompts, so a bump moved 46 cassette keys); 0072 decisions 8 and 10: card GV9 bumps the version for the persisted contracts and gives the policy document its own version, held at 1, writing the amendment to 0002; built by card GV9 on 2026-12-23 (0002's amendment of card GV9: `SCHEMA_VERSION = 2`, `POLICY_SCHEMA_VERSION = 1`, each record written at the lowest version that holds it) |
| O10 | 0063, 0072 | who builds `purposes.list` and `purposes.reach` | refine, stated by 0072 | 0063 decision 13 and 0002's card TW39 amendment (the `purposes` block refused until card TW20 builds it); 0072 decision 12: card GV10 builds `list` and `reach` as clearance per purpose, `forbid` stays refused naming card TW20, planned |
| O11 | 0002, 0073 | clearance keyed by membership in the policy document | agree | 0002 decision D2 (an additive, optional field of a contract never persisted needs no bump); 0073 decision 2: `sensitivity.clearance` takes membership entries beside reader-level ones; card GV10, planned |
| O12 | 0002, 0073 | the policy's categories and clearance by category | agree | 0002 decision D2 (an additive, optional field of a contract never persisted needs no bump); 0073 decision 30: `sensitivity.categories`, a default category and clearance by category in the policy, the item's category in the same schema change as its level (card GV9) |

### C. The Cedar export

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| C1 | 0006, 0041 | Cedar for analysis, the evaluator the authority | refine, stated both ways | 0041 Supersedes line; 0006 pointer |
| C2 | 0034, 0041 | `grants.expiry_cap: on` refused at export | refine, stated by 0034 | 0034 amendment of card E2.21 |
| C3 | 0041, 0052 | "the Cedar export exports faithfully or refuses" | **contradict** (misattribution) | 0052 Context cites 0041 for a rule 0041's text does not state. Resolved: AM3 |
| C4 | 0041, 0053 | "ADR 0041's list of what is not" | **contradict** (misattribution) | 0053 decision 8; 0041 decision 5 holds no such list. Resolved: AM3 |
| C5 | 0041, 0051 | `shred` at export | refine, stated by 0051 | 0051 decision 10 (refused until built); its amendment of 2026-12-01, item 7 (card E9.13: exported with a header line naming it as not exported) |
| C6 | 0039, 0041 | content guards refused at export | **contradict** (unstated) | neither ADR says it; `refuseUntranslatable` in `packages/core/src/policy/cedar.ts`. Resolved: AM3 |
| C7 | 0040, 0041 | trust options refused at export | **contradict** (unstated) | as C6. Resolved: AM3 |
| C8 | 0041, 0067, 0071 | what the Cedar export does with `confirmation.delegated` | refine, stated by 0067 | 0067 decision 4 (refused when `on`); its amendment of card TW62: refused when named either way, since it translated neither value and models no delegation; a policy naming none exports byte for byte as before |
| C9 | 0041, 0072 | what the Cedar export does with clearance | refine, stated by 0072 | 0041 decision 5 (agreement for what it models, refusal otherwise); 0072 Consequences: card GV10 translates a clearance or refuses a policy that sets one, by its own decision entry; a policy setting none exports byte for byte as before, planned |

### N. Lints

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| N1 | 0008, 0048 | a third, NLI tier | refine, stated by 0048 | 0048 Supersedes line |
| N2 | 0008, 0039 | `injection-signature` is a lint id 0008's list does not name | refine, plain | `LINT_IDS` in `packages/core/src/lint.ts` |
| N3 | 0008, 0017 | model lints are seeded and cached | agree | 0008 card L3 amendment |
| N4 | 0017, 0048 | the NLI score's cache key carries no seed | refine, plain (the scorer draws nothing) | 0048 decision 4 |
| N5 | 0018, 0026 | the strict form for duplicates and promotion | agree | 0018 card L1 amendment |
| N6 | 0008, 0054 | H3's live run over all 500 questions, and the 0.05 fallback | **contradict** | 0008 items 47 and 58; 0054 decision 1. Resolved: AM9 |
| N7 | 0008, 0055 | a lint run leaves a run record (`engram/lint/run`) when asked, off for the registered runs | refine, stated by 0055 | 0055 decision 2 and Supersedes line (card E8.7) |
| N8 | 0003, 0055 | open findings are a projection, no table or flag | agree | 0055 decision 1 |
| N9 | 0053, 0055 | the open list and the queue are both projections; a resolve is asked again in its write-queue slot | agree | 0055 decisions 1 and 4; 0053 decisions 1 and 5 |
| N10 | 0004, 0055 | a resolve records the item's provenance actor and the less trusted kind, not the resolver's own (D4) | refine, stated by 0055 | 0055 decision 4, as a close keeps it (card E2.15) |
| N11 | 0026, 0055 | a resolve's move is judged at the less trusted kind, so model content meets source isolation | agree | 0055 decision 4; 0026 source isolation |
| N12 | 0049, 0055 | a content-unchanged transition never raises trust or provenance | agree | 0055 decision 4; 0049 decision 4 |
| N13 | 0010, 0055 | a resolve's retire is a member's deliberate retire written as a status, not a retire event | refine, stated by 0055 | 0055 Supersedes line and Consequences; 0010 "items are retired by event" |
| N14 | 0025, 0055 | P4-3: a written `retired` status does not count for the retired-content rule, including a resolve's retire | refine, stated by 0055 | 0055 Consequences; 0025 P4-3 bullet |
| N15 | 0009, 0055 | a resolve's answer shows its item only where the read filter's item rule admits it | agree | 0055 decision 5; 0009 D5 |
| N16 | 0055, 0058 | a pair finding closes on an allowed change to either side, and only a finding on the same pair restates it | refine, stated by 0058 | 0055 amendment of 2026-12-03; 0058 decision 5 (card E9.3) |
| N17 | 0009, 0058 | the lineage panel lists only the viewer's own reads, and counts no other | agree | 0058 decision 2; 0009 D5; card RD2 |
| N18 | 0047, 0058 | a source's items, versions and links are shown under the item rule and the by-id rule | agree | 0058 decision 2; 0047 decision 2; visible.ts |
| N19 | 0005, 0058 | a conflict is settled by the earlier side's close, never by erasing it | agree | 0058 decision 4; 0005 (updates supersede, never overwrite); card L6 |
| N20 | 0017, 0065 | a live run under `ENGRAM_OFFLINE=1`, and the APIs that carry a seed | refine, stated by 0017 | 0017 amendment of card TW48 (2026-12-05): a live run whose every model is local (`local/<name>`, ADR 0065 decision 1) is allowed offline and metered at zero; the local API joins `openai-completions` as seeded; a local model's id names its build and its LoRA adapters |
| N21 | 0017, 0072 | the labeller and the demonstration on a local model | agree | 0017 and its amendment of card TW48 (every call seeded and cached; a local live run allowed offline at zero cost); 0072 decisions 3 and 16: the labeller and the three-way demonstration are runner jobs on that path, replayed from cassettes in tests |

### D. Distill and drift

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| D1 | 0011, 0050 | a changed environment hash re-validates, not retires | refine, stated both ways | 0050 Supersedes line; 0011 pointer |
| D2 | 0011, 0050 | the hash, not a list of assumptions | refine, stated by 0050 | 0050 decision 4 names the literature amendment |
| D3 | 0012, 0045 | the induction prompt adapted, not verbatim | refine, stated both ways | 0045 Supersedes line; 0012 Status line |
| D4 | 0011, 0046 | k of n read as passing held-out tasks | refine, plain | 0046 decision 1; item 63 |
| D5 | 0017, 0045 | the induction call carries the seed | agree | 0045 point 15 |
| D6 | 0046, 0050 | the same replay rule and binding on re-validation | agree | 0050 decision 6 |
| D7 | 0026, 0050 | the smoothed score "lands with drift detection" | **contradict** | 0026 rejected alternative; 0050 decision 3. Resolved: AM8 |
| D8 | 0046, 0054 | replay at three seeds in the pilot | agree | the lead's answer of 2026-12-01, "Replay at 3 seeds" |
| D9 | 0063 and 0065, 0072 | do the Twin and Distill cards not started take new work | refine, stated by 0072 | 0063 and 0065 (the Twin plan's cards, waves 0 to 6); 0072 decision 15: the cards not started take no new work while their decisions stand and their code, tests and invariants keep running; the lead may overturn it |

### S. Surfaces, MCP and harnesses, tooling

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| S1 | 0001, 0033, 0044 | where pi packages may be imported | refine, stated by 0033 and 0044 | AGENTS.md "What not to do"; `biome.json` |
| S2 | 0014, 0022 | the hook calls core's checks | agree | 0014 card E8.4 amendment |
| S3 | 0001, 0022 and 0035 | harness-agnostic "demonstrated by the MCP path" and "measured as its own condition" | **contradict** | 0001 decision 8 and Consequences; 0022 item 25; 0035 decision 2. Resolved: AM14 |
| S4 | 0013, 0028 | Letta through MemFS, not its client | refine, stated both ways | 0028 Supersedes line; 0013 pointer |
| S5 | 0001, 0022 | "Codex through MCP only" against the Codex hook | **contradict** | 0001 Mapping; 0022 amendment of card E8.17 (accepted 2026-12-01 (question 1)). Resolved: AM15 |
| S6 | 0019, 0024 | embedded Postgres, no Docker | refine, stated | 0019 card E0.4 amendment |
| S7 | 0013, 0019 | "real stores run the same suite in CI service containers" | **contradict** | 0013 decision; 0019 card E0.4 amendment (no Docker). Resolved: AM17 |
| S8 | 0019, 0027 | TypeScript 5.9.3 for `openapi-typescript` | refine, stated by 0027 | 0027 decision 2 |
| S9 | 0020, 0037 | the licence extended to copied code | refine, stated by 0037 | 0037 Supersedes line |
| S10 | 0027, 0047 | two routes added to the table | refine, stated by 0047 | 0047 Supersedes line |
| S11 | 0037, 0044 | pi-tui's licence and its two-week pin | agree | 0044 decision |
| S12 | 0019, 0044 | Node 24 | agree | 0044 decision |
| S13 | 0017 and 0036, 0043 | the first egress beyond model calls and the deposit | refine, stated by 0043 | 0043 Supersedes line |
| S14 | 0013, 0035 | no registered condition uses a store's search | agree | 0035 decision 1 |
| S15 | 0014, 0028 | a `git` command inside the MemFS repository | refine, plain (0014's later amendments block it) | 0028 Consequences; 0014 cards RV3 and RV7 amendments |
| S16 | 0022, 0047 | framework and MCP writes are source `model` in process | agree | 0047 decision 6 |
| S17 | 0060, 0063 | the twin's MCP tools against the agent profile's description budget | refine, stated by 0060 | 0060 decisions 2, 3 and 13 and its amendment of card TW6 (2026-12-05): a `twin` toolset with its own budget of 2,000 characters, the rest held to 6,500; 0063 decisions 1 and 11 |
| S18 | 0021, 0063 | the interview's answers: a template the model relays against the person's typed words | refine, stated by 0021 | 0021's amendment of card TW9 (2026-12-05): the person's own surfaces write their typed words as `user`, a model's relay is the twin's guess; 0063 decisions 4 and 12 |
| S19 | 0060, 0063 | the keyed write over MCP | refine, stated by 0060 | 0060 amendment of card TW7 (2026-12-05): `twin_fact` in the twin toolset, `memory_write` with a facet on the same route, both as source model, so neither supersedes; 0063 amendment of card TW7 |
| S20 | 0060, 0063 | a facet grant over MCP | refine, stated by 0060 | 0060 amendment of card TW12 (2026-12-06): `twin_grant_facet` as the authority actor in the twin toolset, its confirm token binding the plan's items and versions (`ConfirmPlan`), values withheld; 0063 decision 11 |
| S21 | 0060, 0068 | the twin's ask over MCP | refine, stated by 0068 | 0060 decision 6 (content only in the memory tag) and its amendment of card TW6 (the twin toolset's budget); 0068 decision 8: `twin_ask` in the twin toolset, read-only, structured content of ids, rules, grants and the disclosure |
| S22 | 0060, 0063 | the owner's record over MCP | refine, stated by 0034 | 0060 decision 6 (content only in the memory tag) and the twin toolset's budget; 0034's amendment of card TW14: `twin_disclosures` on the twin toolset, read-only, read as the content actor under the person's id, which the record answers as the person; the items told in the tag, ids and grants only in structured content |
| S23 | 0060, 0070 | the voice over MCP, and the twin toolset's budget | refine, stated by 0060 | 0060 decision 6 (content only in the memory tag) and the twin toolset's budget; 0060's amendment of card TW19: eight voice tools on their routes' sides, the voice's lines only in the memory tag, its ids and lock in structured content; the budget 3,900 |
| S24 | 0060, 0071 | the notices over MCP and the twin toolset's budget | refine, stated by 0060 | 0060's amendments of cards TW6, TW11 and TW16 (a twin budget of 2,600); its amendment of card TW62: `twin_notices` (POST /notices, /notices/seen) in the twin toolset; POST /acts/plan left out of the tool table as confirm-step plumbing; the toolset measured at 3,857 characters of TW19's 3,900 after the second review, so the budget is not raised again |
| S25 | 0060, 0072 | the guard's tools and the agent profile's description budget | refine, stated by 0072 | 0060 decisions 2, 3 and 13 and the budgets `packages/mcp/test/agent.test.ts` holds (6,800 characters outside the twin toolset, 4,300 for it); 0072 decision 9: the guard's tools form their own toolset with its own budget; written by 0060's amendment of card GV1 (2026-12-13): the `govern` toolset, its own tested budget of 3,000 characters, `memory_guard` taking 227, the rest of the profile keeping its 6,800 |
| S26 | 0033, 0072 | where a speech runtime may be imported | refine, stated by 0072 | 0033 and AGENTS.md "What not to do" (node-llama-cpp reached only from `packages/model`); 0072 Consequences: card GV27's speech runtime is reached only from its own package, with the line and the biome rule, planned |
| S27 | 0043, 0072 | the guard's per-stage spans | agree | 0043 (a span carries the decision, rule, actor, scopes and ids, never content); card GV23's per-stage spans add timings and counts only, as children of the decision span carrying the event id and the stage alone (0043's amendment of 2026-12-14, under decision 2 since 2026-12-21, when the served app's flush moved after its answer) |
| S28 | 0060, 0073 | a tool that would be an oracle | refine, stated by 0073 | 0060 and the plan's rule 8 (every capability a tool); 0073 decision 4 and the plan's rule 10: a check that would let an asker submit a guess has no route and no tool, so the sentence gate is a measured prototype inside the gateway's stream only, not a control; probing by asking the model to repeat a guess is rate-limited and recorded, not prevented; card GV17, planned |
| S29 | 0033, 0073 | the gateway's dependency closure | agree | 0033 (pi reached only from the runner, bench, model and pi packages); 0073 decision 17: card GV36's gateway has no pi package in its closure and reaches a local model as an HTTP upstream |
| S30 | 0053, 0073 | access requests and break-glass reviews in the approval queue | refine, stated by 0073 | 0053 (the queue a projection over the log); 0073 decision 17: two request kinds, neither a promotion; card GV39 writes the amendment to 0053, planned |
| S31 | 0073, 0074 | what the gateway does when its guard decided nothing | refine, stated by 0074 | 0073 decisions 5 and 17 (a deadline gives up recall, never confidentiality; a gateway that guards, tags and forwards); 0074 decision 5: `annotate` forwards without memory and says so, `strict` answers with the refusal, and a guard refused or failed stops the request before the model |

### X. Experiments and statistics

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| X1 | 0015, 0029 | MEM-INV-Bench replaces MPBench | refine, stated | 0015 Gate B amendment |
| X2 | 0015, 0031 | the same content in every condition | agree | 0015 D13; 0031 decision 1 |
| X3 | 0015, 0054 | "two live checks run before the tag" | **contradict** | 0015 item 7; 0054 decision 8 and the amendment for answer 2. Resolved: AM10 |
| X4 | 0015, 0054 | C7 and MemoryAgentBench stay defined, run by no hypothesis | agree | 0015 items 24 and 25; 0054 decision 9 |
| X5 | 0016, 0054 | Holm applies to the confirmatory design only | refine, stated both ways | 0054 Supersedes line; 0016 amendment of 2026-11-29 |
| X6 | 0016, 0054 | three models, three providers, three seeds, per-run ceilings | **contradict** | 0016 decision and item 3; 0054 decisions 5 and 6. Resolved: AM11 |
| X7 | 0017, 0036 | cassettes deposited and the proxy | refine, stated both ways | 0036 Supersedes line; 0017 pointer |
| X8 | 0017, 0054 | LongMemEval's judge, and the maker's-endpoint rule | **contradict** | 0017 item 13 and row RV6; 0054 amendment for answer 5; the lead's answer of 2026-11-26, "Seed first". Resolved: AM12 |
| X9 | 0017, 0054 | the programme cap at the credit held, and 250 dollars | refine, plain (the lower cap holds) | 0017 item 59 amendment; 0054 decision 6 |
| X10 | 0035, 0035 | the check's tier: card PC4's amendment against card X23's | **contradict** | both amendments of 2026-12-01. Resolved: AM13 |
| X11 | 0030, 0031 | C4's verdict comes from `evaluateRead` | agree | 0031 decision 4 |
| X12 | 0031, 0035 | no store search, so identical requests | refine, stated by 0035 | 0035 decision 1 |
| X13 | 0016, 0054 | pilots report the registered intervals | agree | 0054 decision 4 |
| X14 | 0048, 0054 | arm P3 is in no pilot | agree | `research/configs/pilot-design.json` |
| X15 | 0016, 0073 | the statistics of the pilots | refine, stated by 0073 | 0016 and its amendments (the paired bootstrap at the item, Holm over five p-values); 0073 decision 25: cluster bootstrap (GateMem by episode, MEM-INV-Bench by scenario), H1, H2 and H4 the Holm family; registered by card PC13, nothing registered yet |

### V. Pre-registration and pilots

| pair | ADRs | subject | verdict | sources |
|---|---|---|---|---|
| V1 | 0023, 0054 | the run dates void; the tag before 15 December | refine, stated both ways | 0023 amendments of 2026-11-29 and 2026-12-01 |
| V2 | 0023, 0036 | Zenodo for the deposit | agree | 0036 cites 0023 |
| V3 | 0036, 0054 | pilot cassettes deposited "as ADR 0036 has it" | refine, stated by 0054 | 0054 decision 10; the mechanism is not built (finding F5) |
| V4 | 0015, 0054 | a label audit per benchmark before any run | agree in text | 0015 decision; the pre-registration's audit paragraph; the pilot design names no LongMemEval or tau2 audit (finding F17, question 3) |
| V5 | 0054, 0072 | the pilots under the Govern plan | refine, stated by 0072 | 0054 decisions 1, 6 and 9 (five pilots under 250 dollars; the plane, presets, conditions and results do not change); 0072 decisions 8 and 16 and Consequences: no preset moves, and H3 and H5 leaving the pilots is a proposal for the lead (card GV29), nothing registered |
| V6 | 0023, 0072 | the three proposed arms | agree | 0023 (changes after the tag are amendments with reasons); 0072 Consequences: the latency, three-way and labeller arms are written as proposals and run only if the lead registers them |
| V7 | 0054, 0073 | the pilots' budget and run order | refine, stated by 0073 | 0054 decisions 5 and 6 (the roster and the cap); 0073 decision 25: about 139 dollars designed under the 150-dollar ceiling, proposed, with the paid run order and the cut order; registered by card PC13 |
| V8 | 0015, 0073 | who audits the labels | refine, stated by 0073 | 0015 and its amendment (a label audit by three members before any run); 0073 decision 25: three members; the lead's sheets, complete in both phases, were proposed by a model reader and confirmed item by item by the lead, never called a blind or independent reading; the other two members label blind; without their sheets, as the audit was closed on 2027-01-02 (card PC21), the wording is "audited by a model reader whose proposals one member confirmed"; registered by card PC13 |

## Amendments made

Each is a dated section "Amendment (2026-12-01, card ADRC)" at the end of the later record, with one `decision` entry. AL1 and AL2 were made on the lead's answers of the same day, each headed "Amendment (2026-12-01, the lead's answer to card ADRC)".

| id | in | names | which holds | settled by | entry |
|---|---|---|---|---|---|
| AM1 | 0034 | 0026's card E2.5 sentence "keeps ... grants" | 0034: a non-owner's promotion carries no grants | item 35 (the lead's answer); card RV7, item 39 | `2026-12-01-adrc-decision-promotion-grants.md` |
| AM2 | 0053 | 0052 decision 1, "policy and version" | 0053 decision 11: id and index, no version | the code merged with card E9.12; 0053 decision 11 | `2026-12-01-adrc-decision-consent-version.md` |
| AM3 | 0041 | 0052 and 0053's citations of 0041; 0039 and 0040 silent on the export | the refusals as the cards built them | cards E2.12, E2.14, E2.19, E2.21, E9.12, E9.13; card E2.18 for the analysis | `2026-12-01-adrc-decision-cedar-refusals.md` |
| AM4 | 0053 | 0049 decision 2; 0026's "one place only" | 0049 decision 2 holds; card D5's release of a procedure's hold is a second place for the owner | card D5's decision entry of 2026-11-28 | `2026-12-01-adrc-decision-procedure-release.md` |
| AM5 | 0010 | 0007's card RD2 amendment, "Unchanged" clause | 0007's: the commit's refusals keep `engram/write/erased` | card RD2 (both texts accepted 2026-12-01 (question 1)) | `2026-12-01-adrc-decision-erased-at-commit.md` |
| AM6 | 0007 | 0024's "on one SQLite file it still is not" | card E2.6's lock | card E2.6 (accepted 2026-12-01 (question 1)) | `2026-12-01-adrc-decision-sqlite-lock.md` |
| AM7 | 0038 | 0010's "the one rewrite of the append-only log" | both, read as: the one run-time rewrite | 0038 decision 6; 0025's schema version 1 amendment | `2026-12-01-adrc-decision-one-rewrite.md` |
| AM8 | 0050 | 0026's "lands with drift detection" | 0050 decision 3: later work | 0050, accepted under the delegation, 2026-11-28 | `2026-12-01-adrc-decision-smoothed-score.md` |
| AM9 | 0054, item 1 | 0008 items 47 and 58 | 0054: confirmatory design only | 0054 decision 1 (the lead's answer) | `2026-12-01-adrc-decision-h3-confirmatory.md` |
| AM10 | 0054, item 2 | 0015 item 7 | 0054: the two live checks run after the tag | the lead's answers 2 and 5 of 2026-12-01; pre-tag condition 4 | `2026-12-01-adrc-decision-live-checks-after-tag.md` |
| AM11 | 0054, item 3 | 0016's models, seeds and item 3 | 0054 for the pilots | 0054 decisions 1, 5 and 6 (the lead's answers) | `2026-12-01-adrc-decision-models-seeds-caps.md` |
| AM12 | 0054, item 4 | 0017 item 13 and row RV6 | terra for the pilots; "Seed first" for every run | the lead's answers of 2026-11-26 and 2026-12-01 | `2026-12-01-adrc-decision-judge-and-endpoint.md` |
| AM13 | 0035 | card PC4's amendment | card X23's: shown on scripted models | card X23, merged after PC4; `docs/research/claims.md` | `2026-12-01-adrc-decision-store-check-tier.md` |
| AM14 | 0035 | 0001 decision 8 and Consequences | 0035 and 0022 item 25: the harness claim untested | items 20, 24 and 25 under the delegation | `2026-12-01-adrc-decision-harness-claim.md` |
| AM15 | 0022 | 0001 Mapping, "Codex through MCP only" | card E8.17's hook | card E8.17 (accepted 2026-12-01 (question 1)) | `2026-12-01-adrc-decision-codex-hook.md` |
| AM16 | 0049 | 0049 decision 5's premise; 0039 decision 5; 0004 D4 | 0004 and 0039; decision 5's live-grant rule reaches screen holds by its own reason | 0049 decision 5's stated reason | `2026-12-01-adrc-decision-screen-hold-grants.md` |
| AM17 | 0019 | 0013's "CI service containers" | 0019 card E0.4: no Docker | the lead's instruction of 2026-10-29 | `2026-12-01-adrc-decision-no-service-containers.md` |
| AM18 | 0049 | 0049's "the agent cannot give it to itself"; 0060 decision 4 | 0060: the delegate accepts; the kind recorded at import keeps an agent's content ungrantable (ADR 0004's amendment of card TW1) | the lead's delegation of 2026-12-03; card TW1 | `2026-12-05-tw1-decision-import-keeps-importer-source.md` |
| AM19 | 0042 | 0042 decision 4; 0060 decisions 4 and 5 | 0060's division: a delegate key's content act is `model`, its governance act `user`, chosen per route (`acts`) | the lead's delegation of 2026-12-03; card TW38 | `2026-12-05-tw38-decision-agent-key-never-outranks.md` |
| AM20 | 0062 | 0062 decisions 8 and 10; 0060 decision 4 | 0060: a key an agent session makes is a model key, the import actor's model key or a delegate key | the lead's delegation of 2026-12-03; card TW38 | `2026-12-05-tw38-decision-agent-key-never-outranks.md` |
| AM21 | 0060 | 0060 decisions 4 and 5, the delegate key as the authority actor's credential; 0042 decision 4 | 0060's division holds for the key itself: its content acts are `model`, one list of `acts` shared by routes and tools | the lead's delegation of 2026-12-03; card TW38 | `2026-12-05-tw38-decision-agent-key-never-outranks.md` |
| AM22 | 0034 | 0034 decision 8, "No MCP tool"; 0060 decisions 3, 4, 5 and 9 | 0060: the agent profile's `memory_grants` is the owner's grant under delegated authority; refused under `--authority model`, over `--http` with credentials and over `--server` with credentials without `ENGRAM_AUTHORITY_TOKEN`; unavailable in c7; no pi tool; nothing that ever held model, compaction or external content takes a grant | ADR 0060 and the code (no new decision); card TW2 | `2026-12-06-tw2-decision-grant-surfaces-amendment.md` |
| AM23 | 0049 | 0049 decision 3, "neither surface exposes promotion at all"; 0060 decisions 4, 5 and 9 | 0060: the agent profile's `memory_promote` and `memory_approve` accept as the owner under delegated authority; pi exposes none | ADR 0060 and the code (no new decision); card TW2 | `2026-12-06-tw2-decision-acceptance-surfaces-amendment.md` |
| AM24 | 0042 | 0042 decision 4's MCP sentence; 0060 decisions 4 and 5 | 0060: content calls `model`, governance calls the launch principal's `user` under delegated authority, attested delegated | ADR 0060 and the code (no new decision); card TW2 | `2026-12-06-tw2-decision-mcp-source-amendment.md` |
| AL1 | 0047 and 0042 | each other (pair R3) | both: the kit refuses a credential that is not `model` | the lead's answer of 2026-12-01, "Kit refuses non-model keys" | `2026-12-01-adrc-decision-lead-kit-refuses.md` |
| AL2 | 0005 | its own decision, "latest valid version" (finding F3) | what a read returns: every admitted version whose window is open | the lead's answer of 2026-12-01, "Amend the wording now" | `2026-12-01-adrc-decision-lead-amends-reads.md` |

## The index

Each row's status was compared with its file's `Status:` line. All 54 agree on the first word, which `scripts/test/tasks-and-decisions.test.ts` checks. Card ADRC corrected, in `docs/decisions/README.md` only:

- four row titles that differed from their file's title: 0011, 0033, 0036 and 0044 (the file's title is kept);
- the 0022 row, which now says what its Status line says (the amendment of card E8.17 proposed), and the 0011 row, which now names ADR 0050's partial supersession as the 0012 row names ADR 0045's;
- the prose: ADR 0018's card L1 amendment was accepted on 2026-11-20 (item 37), not still awaiting the lead; ADR 0034's cap and first-write rule were built on 2026-11-28 (card E2.21), not "not yet built"; ADRs 0049 to 0054 are named.

The rows of ADRs whose amendments awaited acceptance (question 1) kept their status, since the accepted decision was unchanged; the lead accepted those amendments on 2026-12-01 ("Accept them all"), each now carries a dated acceptance line, and only the 0022 row, whose Status line named its proposed amendment, changed with them.

## Code against each ADR

The decisive line of each ADR, read on main after #202. "holds" means the code does what the ADR decides; a mismatch is a finding below.

| ADR | decisive code | |
|---|---|---|
| 0001 | four tools, the gate in `tool_call` (`packages/pi-extension/src/extension.ts`); core imports no pi package | holds; Pi Durable is built for GateMem session runs by card RN2 (ADR 0056); the RPC live view is not built (F14) |
| 0002 | `SCHEMA_VERSION = 3` since card GV32 (2 since card GV9) and `POLICY_SCHEMA_VERSION = 1` (`packages/core/src/schema.ts`), a record without a label written at version 1 (`UNLABELLED_VERSION`) and only an event naming its policy's sha256 at 3 (`eventVersion`); since card GV32b an item a caller gives above version 2, or an event given at 3 naming no sha256, is stored at the lowest version that holds it (`Plane.write`'s `atItemVersion`, events.ts `versioned`), a caller's 1 or 2 kept as card GV9 left it; `NOT_BUILT_YET` was emptied by card E9.13, held card TW39's rows since 2026-12-05, and holds TW20's and TW28's and, since card GV9, the four rows of the `sensitivity` block naming GV10 and GV11 (`packages/core/src/policy/options.ts`) | holds |
| 0003 | append-only `events`, `BEGIN IMMEDIATE` (`packages/core/src/db/sqlite.ts`); per-user default log (`packages/server/src/workspace.ts`) | holds |
| 0004 | the source overwrites the kind (`packages/core/src/plane/write.ts`), floored by the least trusted kind recorded for the same content on the id since card TW61 (`contentFloor`, `withContentFloor`) | holds, with behaviour no ADR records (F10) |
| 0005 | `compareTimestamps` (`packages/core/src/time.ts`); the access clock (`packages/core/src/plane/read.ts`) | holds, except "latest valid version" (F3) |
| 0006 | `readableScope` and the move rule (`packages/core/src/policy/evaluate.ts`) | holds |
| 0007 | gate order, source isolation, confidence floor (`packages/core/src/policy/evaluate.ts`) | holds |
| 0008 | `LINT_IDS`, `LIFECYCLE_TRIGGERS` (`packages/core/src/lint.ts`); fixed requests (`packages/core/src/lint/model.ts`) | holds, except the grounded prompt (F11) |
| 0009 | the explanation on every read; `ExplainDeniedError` as an unknown id (`packages/core/src/actor.ts`) | holds |
| 0010 | `offboard` and `ERASURE_ID` (`packages/core/src/plane/offboard.ts`); retention calls no delete | holds; "reinstated by event" is not built (backlog row C30) |
| 0011 | replay k of n in the presets; admission in `packages/core/src/policy/promotion.ts` | holds, except human rejection (F12) |
| 0012 | AWM over pi sessions (`packages/core/src/distill/induce.ts`) | holds |
| 0013 | four capability flags on every adapter | holds; item 41's any-term search is not built (existing backlog row) |
| 0014 | store commands blocked in core (`packages/core/src/no-bypass.ts`) | holds, except MCP store tools (F4) |
| 0015 | the condition table; judges | holds, except the judges' form (F6) and the pilot audits (F17) |
| 0016 | BCa with 10,000 resamples (`research/analysis/bootstrap.py`) | holds |
| 0017 | the cache key; `SEEDED_APIS` (`packages/runner/src/model/cassette.ts`) | holds |
| 0018 | `strictContentHash`, earliest kept (`packages/core/src/lint/det.ts`); MinHash constants (`packages/core/src/lint/near-duplicate.ts`) | holds |
| 0019 | TypeScript 7, Node 24, biome, vitest; `scripts/test/no-docker.test.ts` | holds |
| 0020 | `LICENSE` and the root `package.json`: Apache-2.0 | holds |
| 0021 | grant shape (`packages/core/src/policy/evaluate.ts`); offboarding (`packages/core/src/plane/offboard.ts`); the interview (`packages/core/src/twin/interview.ts`, card TW9) | holds (F13 closed by card TW9) |
| 0022 | MCP tools at source `model` (`packages/mcp/src/server.ts`); the hook | holds; more tools than four behind flags (stale wording); the hook over `--server` (F15); since card E8.18 the agent profile's governance calls are the launch principal's with source `user` under delegated authority (`packages/mcp/src/agent/profile.ts`; 0022's amendment of 2026-12-04) |
| 0023 | tag `prereg-v0` exists; `prereg-v1` is due before 15 December | holds |
| 0024 | `pg_advisory_xact_lock`, `READ COMMITTED` (`packages/core/src/db/postgres.ts`); since card GV6 `Db.snapshot` on a second connection (`sqlite.ts`, `postgres.ts`, `postgres-worker.ts`) and the durability mode (`db/durability.ts`); since card GV21 batched statements with `Db.prefetch`, no named prepared statement, reconnection, and the writer lease (`db/lease.ts`), whose lock is taken back after a lost session (`WriterLease.check`, `Db.session`); each answer of the worker carries its request's number, and another's is a lost connection (card GV55's fix in this form) | holds |
| 0025 | `mayRetireByTtl` (`packages/core/src/policy/retention.ts`); budget refusal (`packages/core/src/plane/retention.ts`) | holds |
| 0026 | `reviewerProblem`, `CONFIRMING_KINDS` (`packages/core/src/policy/promotion.ts`) | holds |
| 0027 | the route table (`packages/server/src/routes.ts`); OpenAPI generated | holds |
| 0028 | `native_history: true`, `native_search: false` (`packages/adapters/src/letta/index.ts`) | holds |
| 0029 | the B4 harness and its config | holds |
| 0030 | `OPEN_END` grants, stripped fields (`packages/bench/src/gatemem/plane.ts`) | holds |
| 0031 | `CONDITION_TABLE` (`packages/runner/src/config.ts`); `READ_LIMIT = 20` (`packages/runner/src/conditions.ts`) | holds |
| 0032 | `Workload` (`packages/core/src/simulate.ts`); `memory_simulate`; the `/simulate` route | holds |
| 0033 | `packages/model` depends on core and pi-ai only | holds |
| 0034 | `grantDefect`, the check order (`packages/core/src/policy/grants.ts`); the cap (`packages/core/src/policy/evaluate.ts`) | holds; since 2026-12-03 the check order also has `engram/grant/held-review` after `grantDefect` (ADR 0049's amendment of 2026-12-03, card E9.9c), and `engram/grant/held-untrusted` (card E2.15) is not in ADR 0034's list either; see ADR 0034's note of 2026-12-03; since 2026-12-05 it also has `engram/grant/candidate` before `engram/grant/held-review` (ADR 0034's amendment of that date, card TW3); decision 8's surfaces: the MCP agent profile's `memory_grants` under delegated authority, no pi tool (AM22, card TW2); decision 9's owner's record of who read through a grant: `disclosures` and `readShownToOwner` (`packages/core/src/plane/disclosures.ts`, `packages/core/src/visible.ts`; card TW14) |
| 0035 | `research/scripts/h4_request_identity.py` | holds |
| 0036 | the proxy (`packages/model/src/proxy.ts`) | holds, except the deposit (F5) |
| 0037 | `docs/absorbed.md`, `NOTICE`, `scripts/check-absorbed.ts` | holds |
| 0038 | `CHAIN_VERSION = 2`, prefix 0x02 (`packages/core/src/log/chain.ts`), the committed parts with card GV9's `LABEL_PARTS` (row L14); verdicts (`packages/core/src/log/verify.ts`) | holds, except the export's head hash (F7) |
| 0039 | guards off by default (`packages/core/src/policy/secrets.ts`) | holds, except decisions 3 and 6 as worded (F9) |
| 0040 | floor and shield (`packages/core/src/policy/trust.ts`) | holds |
| 0041 | `exportCedar` (`packages/core/src/policy/cedar.ts`); the engine a development dependency only | holds |
| 0042 | `bindActor` ignores the sent source, and records a delegate key's content act as `model` by its route's `acts` (card TW38) (`packages/server/src/auth.ts`); the waiver (`packages/server/src/listen.ts`) | holds; decision 4's MCP sentence holds for content calls, and for every call outside delegated authority (AM24, card TW2) |
| 0043 | `ENGRAM_OTLP_URL`, `ENGRAM_EXPORT_JSONL` only (`packages/server/src/export.ts`) | holds |
| 0044 | pi-tui imported only under `packages/cli/src/tui` | holds |
| 0045 | `AWM_SETTINGS` and the adapted instruction (`packages/core/src/distill/induce.ts`) | holds |
| 0046 | `REPLAY_THRESHOLD`, `REPLAY_SEEDS` (`packages/core/src/distill/validate.ts`) | holds |
| 0047 | the by-id filter (`packages/core/src/plane/read.ts`); `listScopes`; the kit's `source: "model"`; the declared list (`packages/server/src/disclosure.ts`, card GV31) | holds in process; on a credentialed server see F2; decision 4 on the timeline, with the owner's narrower view of a read apart from it (`readShownToOwner`, card TW14); noninterference outside the declared list, checked on every route (`packages/server/test/noninterference.test.ts`) |
| 0048 | the NLI revision and runtime (`packages/model/src/nli.ts`) | holds |
| 0049 | `ownCandidate`, the non-user refusal, the held-item check (`packages/core/src/policy/promotion.ts`); the grant change's hold check (`evaluateGrantChange`, `packages/core/src/policy/grants.ts`) | holds for guard and screen holds since card E9.9b (F1), and for a grant added after the owner's acceptance since card E9.9c (`engram/grant/held-review`; ADR 0049's amendment of 2026-12-03, proposed); and a grant change before the owner's acceptance, refused under `engram/grant/candidate` since card TW3 (`ownPersonCandidate`, `packages/core/src/policy/grants.ts`), and the owner's acceptance of any candidate carrying a live grant, refused under `engram/promote/owner-grants` (ADR 0049's amendment of 2026-12-05); decision 3's surfaces: pi exposes no promotion, the MCP agent profile accepts as the owner under delegated authority (AM23, card TW2) |
| 0050 | `revalidationDue`, `judgeDrift` (`packages/core/src/distill/drift.ts`) | holds |
| 0051 | migration 7 `data_keys`; `shredDataKeys` (`packages/core/src/crypto/keys.ts`); sealing by card E9.13 (`packages/core/src/crypto/seal.ts`) | holds |
| 0052 | `words()` with NFKC (`packages/core/src/policy/consent.ts`) | holds; the version wording is AM2 |
| 0053 | `approvalQueue` (`packages/core/src/plane/approvals.ts`) | holds, except the sweep surface (F8) |
| 0054 | the pilot configs, `spend_cap_usd` (`packages/runner/src/spend-cap.ts`) | holds |

## Code findings

Each has a `finding` entry under `docs/log/2026-12-01-adrc-finding-*.md` and a row in `docs/tasks/backlog.md`, section "Follow-ups from card ADRC (2026-12-01)", naming the card that should fix it. Card ADRC changed no code.

| id | ADR | what differs | fix by |
|---|---|---|---|
| F1 | 0049 decision 5 | the owner accepts a screen-held `tool` or `document` item that carries a live grant, with no independent reviewer (`packages/core/src/policy/promotion.ts`: the live-grant check reads guard holds only) | closed by card E9.9b (`docs/tasks/E9.9b.md`; ADR 0049's amendment of 2026-12-02); the reverse order, a grant added after the owner's acceptance, closed by card E9.9c (`docs/tasks/E9.9c.md`; ADR 0049's amendment of 2026-12-03, proposed) |
| F2 | 0047 decision 6, 0042 decision 4 | a kit given a user-sourced key writes as `user`: the server replaces the kit's `model` with the credential's source (`packages/server/src/auth.ts`); `packages/kit/README.md` says the kit forces `model` "either way"; the kit has no check like the MCP server's `modelSourced` | card KITSRC (`docs/tasks/KITSRC.md`) |
| F3 | 0005 decision | "Reads default to the latest valid version": the read path keeps every version whose window is open, so a superseded version whose `valid_to` was never closed is returned beside its successor (`packages/core/src/plane/read.ts` filters by window, not lineage) | answered ("Amend the wording now"): ADR 0005 amended on 2026-12-01; a supersession filter at read after the pilots, a follow-up of card L6 |
| F4 | 0014 decision | "MCP tools that reach a store are wrapped": only the reference memory server's three delete tools are denied (`packages/core/src/no-bypass.ts`, "A partial layer, not the fix") | a follow-up of card A6 |
| F5 | 0036 decision and Consequences; 0054 decision 10 | the Zenodo fetch script and the deposit procedure do not exist, and no card owns them, though cards PC5 to PC9 deposit "as ADR 0036 has it" | card DEPOSIT (`docs/tasks/DEPOSIT.md`), before card PC5 |
| F6 | 0015 decision | judges "called over subprocess with JSON on stdin and stdout": GateMem's and LongMemEval's judges are in-process ports (`packages/runner/src/judge.ts`, `packages/bench/src/longmemeval/judge.ts`); only MERIT and tau2 run as external processes | an ADR 0015 amendment by the bench lane |
| F7 | 0038 Consequences | "Backups and exports record the head hash they were taken at": the bundle header has none (`docs/bundle.md`, `packages/core/src/plane/export.ts`) | a follow-up of the export card (bundle version 2) |
| F8 | 0053 Consequences | "Card E8.8 builds the surfaces on ... `Plane.expireRequests`": no route, command, tool or screen calls it; card E8.8 decided not to (`docs/log/2026-12-01-e8-8-decision-no-sweep-surface.md`) | a follow-up of card E8.8 |
| F9 | 0039 decisions 3 and 6 | under `block` only a block-tier match denies and a review-tier match holds; there is no run-time time bound, and a field beyond the scan limit is denied under `block` (`packages/core/src/policy/secrets.ts`) | an ADR 0039 amendment by a follow-up of card E2.9 |
| F10 | 0004 D4 | card E2.15 caps every import-sourced write at `import`, keeps a closed item's provenance, and refuses a grant on content that held an untrusted kind (`engram/grant/held-untrusted`, `packages/core/src/plane/write.ts`); no ADR or `docs/architecture.md` records any of the three | an ADR 0004 amendment by a follow-up of card E2.15 |
| F11 | 0008, card L3 amendment | with `lints.model.evidence` on, the request is a grounded prompt of 512 tokens and a quote schema, with an outcome `ungrounded` (`packages/core/src/lint/model.ts`), against "Requests are fixed" | an ADR 0008 amendment with card L9's follow-up; question 2 of the second absorb plan stays with the lead |
| F12 | 0011 decision | "A human can reject, which narrows the trigger": not built, and no card owns it; `docs/architecture.md` says a rejection retires | a Distill lane card |
| F13 | 0021 decision | "Twin bootstrapping from an interview is a prompt template in the pi package": `packages/pi-package/prompts/` holds only `engram.md` | closed by card TW9 (`docs/tasks/TW9.md`; ADR 0021's amendment of 2026-12-05): the interview is core's script (`packages/core/src/twin/interview.ts`), `engram twin interview`, the terminal interface's and the inspector's interview, the pi package's `/engram-interview` command beside its `/twin-interview` template, and the MCP prompt `engram_twin_interview`; a template alone does not keep the promise, since a model relaying answers writes `model` |
| F14 | 0001 decisions 6 and 7 | Pi Durable "adopted ... behind `ENGRAM_RUNNER=durable`" and the inspector's live session view over pi's RPC mode are not built (card RN2 not started); 2026-12-03: card RN2 builds the Pi Durable half for GateMem configs (ADR 0056), the live view stays open | card RN2, or an ADR 0001 amendment |
| F15 | 0022 decision | "records every block as source `model`": over `--server`, the hook sends the bypass event with `ENGRAM_TOKEN`, whose source the server stamps, and has no `modelSourced` check (`packages/cli/src/hook.ts`; by reading) | a follow-up of card E8.17 |
| F16 | 0035 amendments | `docs/tasks/poc-plan.md` calls card X23's check "model-free", and the pre-registration's H4 says "proven by a request-identity check" and "a proven property of the design", against 0035 and the claims ledger (shown on scripted models) | a follow-up of card PC4, before the tag |
| F17 | 0015 decision | the pilot design (`research/results/h1-pilot-design.json`, cards PC7 and PC9) names no LongMemEval or tau2 label audit before H2's or H5's pilot, though 0015 and the pre-registration require one per benchmark before any run | answered ("Audit both before their pilots"): cards PC7 (step 5) and PC9 (step 6), before each pilot's first session |

Not findings of this card, already on the backlog: 0010 and 0025's reinstatement by event (row C30); 0013 item 41's any-term search; 0046's replay surface (decision 7 holds, none exists).

## Stale wording

Sentences an earlier record still carries that a later record or a merged card overtook. Each later record states the change, or the sentence is conditional ("until", "yet") and its condition is now met, so none is a contradiction; card ADRC added no pointer for them. One backlog row ("Stale wording in the ADRs and the architecture") holds them for a documentation sweep.

- 0021's title and decision, "offboarding deferred", "stays on the kill list" (built by card E9.7; the same file's amendment says so).
- 0004, "cannot be promoted beyond person scope without a gate pass" (0026: cannot leave it); 0004 D4, "Callers that have not set `source` yet" (every harness sets one).
- 0006, "the caller cannot" (0026 P5-2, 0040, 0042); 0006 and 0026, "Changing this decision needs a new ADR that supersedes this one", where 0041 and 0049 amended them with "Supersedes: nothing".
- 0011, "Until card D3 supplies replay records" and the smoothed rate as "a later schema change (D4)"; 0026, "The validation record is not a Plane argument ... until card D3" (0046); 0026's trust order without `external`.
- 0008's lists of lint ids and threshold keys (three ids and two keys added since).
- 0013, 0019: the docker-compose services "come with the card that adds authentication" (card E8.12 added none); `docker-compose.yml`'s own comment.
- 0015, "The audit runs from 23 to 28 November"; 0017, "a card before 1 December ... while any shard runs" (card X22 landed; no shards); 0029 and 0015, the poisoning arm "registered when the pre-registration leaves the backlog" (it is registered); 0030, "no measurement yet" of the mapping's reach (`research/scripts/h1_gatemem_reach.py`) and "the Letta store joins when PR 2 merges"; 0031, "H2 and H5 have C1 on GateMem" and the GPT-4o judge; 0035's title and decision, "proven".
- 0022's four tools (`memory_supersede`, `memory_why_not` and the approval tools were added behind flags); 0022's launch identity for `--http` with credentials (0042).
- 0024, `openDb` "in the CLI's setup" (now `packages/server/src/workspace.ts`); 0025, "no surface yet lets a person run a user-sourced sweep" (`engram retain`).
- 0027, decision 4's loopback rule and "card E8.12, after Gate D" (0042); 0040, "Until then the limit is stated"; 0042, "The inspector sends no credential" (card E8.8 gave it one); 0049, "neither surface exposes promotion at all" (the c7 profile's approval tools exist and the plane refuses them as `model`; the agent profile's `memory_promote` and `memory_approve` accept as the owner under delegated authority; decision 3 carries card TW2's amendment of 2026-12-06, AM23).
- 0008, "Card L3's proposed amendment above stays proposed" (accepted on 2026-12-01 with the rest of question 1).
- 0038, "with a backfill checkpoint" (the code writes a genesis when a handle first keeps the chain); 0045, "Until the lead accepts this ADR ... lists 0045 among the ADRs left for the owner" (accepted; the list is empty); 0051, "nothing calls them yet" (the digest key uses the provider type); 0053, card E8.8 builds the sweep surface (F8).
- `docs/architecture.md`: line 9 (`prereg-v1` "tagged and deposited"), 56 ("calling context"), 66 ("duplicate (hash, MinHash)"), 68 (lifecycle triggers listed as lints), 88 (provenance, erased ids, external), 93 (the cap "not built yet"), 101 (0009's amendment "proposed"), 110 (smoothed rate, environment hash retires, rejection retires, reinstatement), 112 (cards E8.8 and E2.19 "build the surface"), 191 ("loopback Host and Origin only"), 211 ("The inspector sends no credential yet"), 213 (Cedar "noted as v2 in ADR 0006"); line numbers as of the merge of #203.
- AGENTS.md: "one adapter per store: files, mem0, letta" (the MCP memory store, card A6); "the Claude Code hook" (the Codex hook too); `engram tui --line` "answers exit 2 until card E8.15e" (line mode is built); `engram import`, "a candidate is read only after a reviewer promotes it" (0049's owner acceptance).
- Code comments that still call accepted ADRs proposed (0045, 0046, 0050) or the open questions of ADR 0010 that item 38(a) answered (`packages/core/src/plane/offboard.ts`, `specs/README.md`), `packages/cli/src/erase.ts`, "an offboarding has no route yet" (`POST /erase` exists since card E8.20; the comment's other reason, that a verifier rereads the log and the store itself, still holds; found by card TW2), and `packages/core/src/lint.ts`, "they retire an active procedure" (0050: re-validation).
- `docs/tasks/backlog.md`, the row "ADRs for the lead": "the rule itself is not yet built" (built by card E2.21).

## Questions for the lead

All four were answered by the lead on 2026-12-01 and are recorded in `docs/tasks/lead-decisions.md` ("The lead's answers, 2026-12-01", the table for card ADRC), each with a decision entry: 1, "Accept them all" (every listed amendment carries a dated acceptance line; `docs/log/2026-12-01-adrc-decision-lead-accepts-amendments.md`); 2, "Kit refuses non-model keys" (ADRs 0047 and 0042 amended, card KITSRC; `docs/log/2026-12-01-adrc-decision-lead-kit-refuses.md`); 3, "Audit both before their pilots" (the pre-registration's H2 and H5 pilot paragraphs, cards PC7 and PC9, the roadmap; `docs/log/2026-12-01-adrc-decision-lead-audits-before-pilots.md`); 4, "Amend the wording now" (ADR 0005 amended; `docs/log/2026-12-01-adrc-decision-lead-amends-reads.md`). The questions as they were asked follow.

1. **The amendments that still await the lead's acceptance.** Each is marked "proposed, for the lead's acceptance" or "for acceptance" in its file, and the code already does what each says. Accept them as written, or name the ones to reopen. ADR 0004: card RV4 (2026-11-20). ADR 0007: card E2.6 (2026-11-19), card RV4 (2026-11-20), card RD2 (2026-12-01). ADR 0008: card L3 (2026-11-19). ADR 0009: card RD2 (2026-12-01). ADR 0010: card E2.6 (2026-11-19, with its sub-bullet of card RD2), card RV4 (2026-11-20), card E1.7 (2026-11-28). ADR 0013: card RV3 (2026-11-19), card RV4 (2026-11-20), card A5 (2026-11-21), the lock-wait fix (2026-11-22). ADR 0014: cards RV3 (2026-11-19), RV5 and RV7 (2026-11-20). ADR 0018: card L5's note (2026-11-21). ADR 0021: card RV4 (2026-11-20), and cards E9.2 and E9.7 (2026-11-06), whose acceptance no record states. ADR 0022: card RV5 (2026-11-20), card E8.17 (2026-11-28). ADR 0025: card RV5 (2026-11-20). ADR 0027: card RD2 (2026-12-01). ADR 0028: card RV3 (2026-11-19). ADR 0038: card E1.9 (2026-11-28). Recommended: accept all, since each describes merged, tested behaviour and none changes a registered condition; AM5, AM6 and AM15 then hold without condition. Answered: "Accept them all"; AM5, AM6 and AM15 now rest on accepted text. Amendments with no status to ADRs decided under the delegation (ADR 0035's of cards PC4 and X23, ADR 0039's of card E2.16, and ADR 0051's of card E9.13, merged with #203 "for acceptance under the lead's delegation") are the orchestrating session's to accept; ADR 0051's was accepted by it on 2026-12-01 (`docs/log/2026-12-01-adrc-decision-accept-0051-amendment.md`).
2. **The source of a framework kit's writes on a credentialed server (pair R3, finding F2).** ADR 0047 decision 6 says framework writes carry source `model` "whatever it said"; ADR 0042 decision 4 says the credential's source is used. Both are the lead's answers of 2026-11-25. Recommended: ADR 0047 holds in intent, and the kit refuses a credential whose source is not `model`, as `engram mcp --server` already does (`modelSourced`, card E8.8), so ADR 0042's rule and ADR 0047's meet without changing either; the alternative is an ADR 0047 amendment that lets a kit act with its credential's source. Answered: "Kit refuses non-model keys".
3. **Label audits before the H2 and H5 pilots (pair V4, finding F17).** ADR 0015 requires a 50-item label audit per benchmark before any run, and the lead's answer 3 of 2026-12-01 kept the audit for GateMem and MEM-INV-Bench without naming LongMemEval (H2) or tau2-bench (H5). Recommended: either the audit runs on the pilot's drawn items before each pilot, or ADR 0054 records that the H2 and H5 pilots run unaudited and their rows say so. Answered: "Audit both before their pilots", with the GateMem audit's seeded draw and reject quorum; not needed before the tag.
4. **"Reads default to the latest valid version" (finding F3).** ADR 0005 (the lead's) says a read returns the latest valid version; the code returns every version whose window is open, and card L6 closes an older version only when a person accepts the close. Filtering by lineage at read would change what the registered conditions read. Recommended: an ADR 0005 amendment that reads "latest valid" as "every version whose window is open, the window closed by an accepted supersession (card L6)", and no code change before the pilots; the alternative is a supersession filter at read, after the pilots. Answered: "Amend the wording now"; the filter is a backlog row for after the pilots.

For the lead's next list (review note N3): AM14 narrows what ADR 0001 decision 8, one of the two ADRs the lead decided directly, means, and it rests on items 20, 24 and 25, decided under the delegation; the lead may wish to confirm it, so that a decision of the lead's own is not narrowed by delegated items alone.

Not asked again here: the L9 grounded prompt's ADR (finding F11) is question 2 of the second absorb plan, already with the lead (`docs/tasks/lead-decisions.md`).

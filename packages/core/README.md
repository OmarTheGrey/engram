# @engram/core

The plane itself: the schema, the hash-chained event log, the policy engine with its content guards and trust floors, the lints, explain, who can read, replay, the simulator, the distill pipeline's induction and admission, offboarding and the no-bypass checks. Every decision Engram makes is made here. Everything else in the repository is a surface or a harness that calls this package. Back to the [root README](../../README.md); the design is [`docs/architecture.md`](../../docs/architecture.md).

## Rules

- **Only core holds policy logic** (AGENTS.md rule 1). A surface that needs to know whether something is allowed asks core; it never decides itself.
- **No store I/O.** Core talks to a store only through the `Adapter` interface it defines (`src/adapter.ts`); the adapters live in `packages/adapters`. Core's own I/O is its event log (`src/db/`), reading the preset files (`src/policy/load.ts`), and resolving paths on disk for the no-bypass check (`src/no-bypass/paths.ts`, which follows links with `realpath`).
- **No model calls** (rule 4). Model-based lints and the distiller receive a `ModelCall` (`src/model.ts`) injected at construction. Core imports nothing from pi-ai, pi-coding-agent or pi-durable.
- **No clock, no randomness.** Every time is passed in (`at`), and ids come from an injected `newId`. The one exception, the Postgres transport's connection and query timeouts, decides nothing.
- **Every decision is one event** with a `reason` and a `policy_id` (rule 3). A decision without an event is a bug.
- **Schema changes are their own PR** (rule 5): edit `src/schema.ts`, bump `schema_version`, add a migration, run `make api`.

## Main modules

| module | what it holds |
|---|---|
| `src/schema.ts` | the Zod contract: `MemoryItem`, `MemoryEvent`, `Policy`, `Explanation`, `LintFinding`, `Grant`. JSON Schema, OpenAPI, the TypeScript client and the Python types are generated from it |
| `src/plane.ts` | `createPlane(deps)` and the `Plane` interface: `write`, `checkWrite`, `read`, `promote`, `changeGrants`, `retain`, `lint`, `simulate`, `recordBypass`, `explain`, `export` (the rows of a bundle, card E9.8, each with its portability class and, with `portable`, the provided and observed only, card TW31), `whoCanReadItem` and `whoCanRead` (card E2.13), `readById` and `listScopes` (card E8.14), `guard` (the read with a name, a cap and a clock, card GV1: the first k admitted items, the read event's id, five stage timings from the injected `timer`; `src/plane/guard.ts`), `declareConsent`, `withdrawConsent` and `consent` (a person's own opt-outs, card TW40), `withhold`, `release`, `pause`, `resume` and `withholds` (what a person keeps back, card TW11, ADR 0069), `events`, and `distill` (not wired: card D2 built induction as a `Distiller`, which the runner calls; the one-call method is backlog work) |
| `src/twin/` | card TW6: `facets.ts`, the twin's closed facet list, the profile fact record's check, the key format and suggested keys as data; `profile.ts`, `readTwinProfile`, a person's profile from one narrowed `Plane.read` as the caller, by facet and standing, within a budget (see "The twin profile" below); card TW9: `interview.ts`, the twin interview's script as data and its rules (see "The twin interview" below); card TW7: `slots.ts`, the keyed write `writeFact` and a slot's proposal (see "Keyed slots" below) |
| `src/plane/` | one file per operation: `write.ts`, `read.ts` (also the by-id read, card E8.14), `scopes.ts` (the scopes an actor can see, card E8.14), `erasures.ts` (card GV69: what the log says of the erasures it holds, read by an offboarding and by the receipt), `retrieve.ts` (the core retrieval pipeline), `text-index.ts` (card GV5: the text index of migration 16, its stated tokeniser and stopword list, the scope-partitioned postings and the guard's ranked fetch under `retrieval: { pipeline: "index" }`), `promote.ts`, `grants.ts`, `retention.ts`, `lint.ts`, `simulate.ts`, `who-can-read.ts` (card E2.13), `reached.ts` (card GV59d4: the items an asker reaches, by the indexes, what is kept from it left in the database; what the findings, a source's lineage, the scope list, a supersession plan and why-not read), `timeline.ts`, `timeline-table.ts` and `timeline-fill.ts` (card GV59d4, ADR 0080, migration 25: a page of the events an actor may see and their counts, the tables they are read by, and who fills those of an older log, with nobody waiting), `export.ts` (card E9.8), `adopt.ts` (taking in what a store already holds), `offboard.ts` (handover, erasure and the deletion report; a core function, no surface calls it yet), `commit.ts` (the commit protocol under the log's lock), `bypass.ts`, `before-read.ts`, `consent.ts` (the opt-outs a person declares, in the side table `consent_opt_outs`, card TW40), `withhold.ts`, `withhold-table.ts` and `withheld.ts` (what a person keeps back and the read filter's check of it for every caller, card TW11) |
| `src/vendor/` | `gitleaks-rules.ts`: gitleaks' rules as generated data, regenerated by `make gitleaks-rules` (card E2.9); never edited by hand |
| `src/policy/` | the pure evaluator: `evaluate.ts` (`evaluateWrite`, `evaluateRead`, the grant rule), `load.ts` (YAML loading, `loadPreset`, `PRESETS`), `retention.ts`, `promotion.ts`, `grants.ts`; `secrets.ts` (card E2.9: the secret and personal-data guard, one rule table shared with the bypass redactor, the reason naming only the kind and the length), `backtracking.ts` (the adversarial inputs every rule is timed on) and `injection-screen.ts` (card E2.10: weighted rules that hold an instruction to the agent as a candidate; a floor, not a defence); `trust.ts` (card E2.11: the trust floors, opt-in, ADR 0040); `cedar.ts` (card E2.12: `exportCedar`, the policy as a Cedar schema and policy set, checked against the evaluator by a differential test; the typed evaluator stays the authority, ADR 0041), `withhold.ts` (which reader a withhold keeps an item from, and who may set or lift one, card TW11) |
| `policies/` | the three presets, `strict.yaml`, `medium.yaml`, `permissive.yaml`; `medium-trust.yaml` is medium with both trust floors on and is not a registered preset |
| `src/events.ts`, `src/items.ts`, `src/replay.ts` | appending events, the projection of the item set, and `itemsAt(db, seq)`, which rebuilds the item set at any event from the log alone |
| `src/db/` | the `Db` interface, `openSqlite` (node:sqlite) and `openPostgres`, and the migrations |
| `src/log/` | the tamper-evident log (card E1.6, ADR 0038): `chain.ts` (each event chained by its content-free skeleton in the append's transaction), `redact.ts` (what offboarding erases, held as salted commitments), `merkle.ts`, and `verify.ts` (what `engram log verify` reports) |
| `src/export/` | `otel.ts`: `decisionSpan`, an event as an OpenTelemetry span with no memory content (card E8.13, ADR 0043) |
| `src/lint/` | `det.ts`, the deterministic lints (expired validity, changed source, scope or class mismatch, missing provenance, orphaned source, duplicate, injection signature, and the near-duplicate tier); `near-duplicate.ts` (card L5: MinHash candidates, then IDF cosine with vetoes on rare terms, numbers and polarity); `model.ts`, the model-based ones (contradiction, unsupported claim); `nli.ts` (card L7: an injected NLI scorer that drops consistent pairs before the contradiction model, ADR 0048); `supersession.ts` and `intervals.ts` (card L6: proposed closes over Allen interval relations) |
| `src/supersede.ts`, `src/portable.ts` | the head of a supersession chain and the plan a surface shows before a close is applied (card L6); what a memory bundle holds (card E9.8, `docs/bundle.md`) and each row's portability class and reason (card TW31), read through `plane/origins.ts` (`contentOrigin`, `classOf`, `classReason`), the reading of the log the twin profile's standings share |
| `src/no-bypass.ts` | `shellBypass` and `toolBypass`: does a shell command or a file tool reach a store or the log directly? Its parts are in `src/no-bypass/`, one file per kind of spelling (a path's other names, a shell's operators, the CLI's own programs). Used by the pi extension and the Claude Code hook |
| `src/visible.ts` | `visibleEvents`: which events a viewer may see |
| `src/side-tables.ts` | the register of person-keyed side tables (card TW40, the Twin plan's rule 10): each table that holds a person's data, and the sweep an offboarding runs over it in its report's transaction |
| `src/oracle.ts`, `src/dogfood.ts` | the invariants' oracles, written independently of the evaluator, and the twin dogfood's violation report built on them |
| `src/distill/` | the episode format and the secret scrub of the session recorder (card D1); `induce.ts` and `skill.ts` (card D2: Agent Workflow Memory's induction adapted to tool-use sessions, ADR 0045, its candidates as SKILL.md, and a rule-based control); `validate.ts` (card D3: the replay admission decision, from which `Plane.promote` derives the validation record itself, ADR 0046) |
| `src/content-hash.ts`, `src/time.ts`, `src/actor.ts`, `src/model.ts` | the normalised content hash, full-precision timestamps, the `Actor` type and the `ModelCall` type |

Scripts: `scripts/export-schema.ts` (run by `make api`), `scripts/faults.ts` (the fault catalogue in `fixtures/faults/`, and `make fault-workspace`), `scripts/dogfood-report.ts` (`make dogfood-report`), `scripts/gitleaks-rules.ts` (`make gitleaks-rules`) with `scripts/admission.ts` (whether a rule is admitted, by how its time grows on adversarial inputs), `scripts/secret-guard.ts` (the guard's findings for `research/scripts/secret_guard.py`) and `scripts/injection-corpus.ts` (card E2.10's corpus run for `research/scripts/injection_screen.py`).

Benchmarks: `bench/plane-overhead.ts` (card X15, with tinybench): latency samples of `Plane.write` and `Plane.read` on the fake and files stores per size and preset, beside bare `node:sqlite`, with the statements each call makes; `make perf-budget` turns the committed samples into `research/results/h2-perf-budget.json`. `bench/guard.ts` (card GV2): the guard's latency harness, on the workload `research/configs/guard-workload.json` states, seeded by the bulk loader `bench/seed-loader.ts` (the events `Plane.write` appends, in batches, the chain kept) and driven open-loop by `bench/open-loop.ts` through `engram serve`'s app on loopback; `make perf-budget MEASURE=guard` writes its samples, and the guard table joins the same result once they are committed.

## Use

A plane over the in-memory fake store, under the medium preset. A write in one's own person scope is allowed; a read by another person returns nothing.

```ts
import { createFakeAdapter } from "@engram/adapters";
import { type Actor, createPlane, loadPreset, type MemoryItem, migrate, openSqlite } from "@engram/core";

const db = openSqlite(":memory:");
migrate(db);
let n = 0;
const newId = () => `01920000-0000-7000-8000-${String(++n).padStart(12, "0")}`;
const plane = createPlane({ db, adapter: createFakeAdapter(), policy: loadPreset("medium"), newId });

const at = "2026-11-21T12:00:00Z";
const alice: Actor = { id: "person:alice", level: "person", memberships: ["person:alice"], source: "user" };
const item: MemoryItem = {
  id: newId(), class: "semantic", scope: "person:alice", owner: "person:alice",
  content: "The deploy key rotates every 90 days.",
  provenance: { kind: "user", ref: "cli", hash: `sha256:${"0".repeat(64)}`, actor: "person:alice" },
  confidence: 0.9, valid_from: at, valid_to: null, ttl: null, grants: [],
  version: 1, lineage: [], status: "active", store_ref: null, schema_version: 1,
};

const { event } = await plane.write(alice, item, at);
// event.decision "allow", event.policy_id "preset.medium/write/person"

const read = await plane.read(alice, { text: "deploy key", at });
// read.explanations[0].score.components: { relevance: 1, confidence: 0.9, recency: 1 }

const bob: Actor = { id: "person:bob", level: "person", memberships: ["person:bob"], source: "user" };
(await plane.read(bob, { text: "deploy key", at })).items.length; // 0
```

## The twin profile (card TW6)

What the employee twin's cards build on (ADR 0063, decision 11). A profile is a convention, not a schema: a profile fact is a semantic item whose content is the record `{facet, key, value}`.

- `FACETS`, `Facet`: the closed list of nine facets, in the order a profile shows them.
- `checkProfileFact(content)`: the record's check, pure, with the first problem in words; `factOf(item)` adds that a fact is semantic. No gate calls it: a surface checks before it writes, and a malformed record is a note.
- `FACT_KEY` (with `FACT_KEY_MAX`, `FACT_VALUE_MAX`, `FACT_LIST_MAX`): the key format, lower-case words joined by `_`, `-` or `.`, so two facts' keys compare as written (card TW7's keyed slots). `SUGGESTED_KEYS`: keys to offer per facet, data.
- `standingOf(kind, origin)`: confirmed, adopted, guessed or external, from the provenance kind and the item's origin as the log records it (`ReadWithin.origins`, `plane/origins.ts`), never from a field a store file can forge. Since card TW31's review fix pass it is the export's portability class renamed (`classOf` over `contentOrigin`, one reading of the log for both): confirmed is provided or observed, guessed is inferred; the least trusted kind any save of the content recorded counts, the person's import actor is the person, and a promotion by someone else keeps its source's maker. Card TW8 extends it with the person's confirmation.
- `readTwinProfile(plane, reader, person, { at, valid_at?, budget? })`: the one entry. Guarantees: one `Plane.read` as the reader, never as the person (decision 6), narrowed (`ReadQuery.within`, `profileWithin`) to the person's scope and the person's own items elsewhere, so nothing else is returned, explained or counted for utility; an item reached only through a grant the read filter does not admit is never counted, so a colleague's answer, read event and visible events are the same whether ungranted or expired-grant facts exist (`test/property/twin-profile.test.ts`); `omitted` (the budget's and a read limit's) is shown to every reader, and the lists of what was left out and of what another principal owns, and the person's own waiting candidates, to the person alone. `arrangeProfile(read, reader, person)` is the pure arrangement of such a read; `twinProfile` is an alias that returns the profile alone.

## The person confirms (card TW8)

ADR 0067, ADR 0063 decision 5. `src/plane/confirm.ts` and the pure rules in `src/policy/confirm.ts`.

- `Plane.confirm(actor, itemId, at, { delegated?, id?, asked? })`: the owner's user-sourced statement of a guess's words as a new item, no lineage, no grants, ref `#confirms=<guess>`; the guess retired with its provenance kept. A profile fact goes through `writeFact` with the guess left out of its slot (`SlotConfirm`). `Plane.checkConfirm` gives the decision with no event.
- Refusals, one deny event each: `engram/confirm/unknown` (said alike for an id the actor may not read and one never held), `owner`, `source`, `delegated` (unless `confirmation.delegated: on`), `not-a-guess` (retired, a window that covers no time, or content that is not `inferred`), `stale`.
- `confirmActs(policy)`: the act's side of card TW38's division, content unless the option is on; `actingSource` lowers a delegated content act to `model`. The surface passes `delegated` from what it knows, never from a request body.
- `confirmationOf(db, itemId)`, `confirmationsOf(db, person)`, `confirmationIn(event)`: the link, a projection of the statement's own event (its ref and the reason only `Plane.confirm` writes); no side table, so nothing for the register of person-keyed tables.

## The voice profile (card TW19)

ADR 0070. `src/twin/voice.ts` (pure), `src/twin/stylometry.ts` (pure), `src/plane/voice.ts` and the side table of `src/plane/voice-lock-table.ts` (migration 12).

- `validateVoice(input, { samples, learner })`: OpenExecutive's limits and rules, ported: habits and things to avoid about the writing, naming no action, link, handle, amount, tool name or instruction; short greetings and sign-off; each exemplar a verbatim span of the sample it cites (`ownWords`: quoted replies and forwarded mail dropped, an AI twin's labelled draft left out), contact details masked; a failing field refuses the profile, its problems naming fields and rules, never text.
- `voiceLines` and `parseVoiceLines`: the voice as the lines of a profile fact `{facet: tone, key: voice}`; `checkVoiceItem`: the drafting path's check of a stored item.
- `writeVoice(deps, actor, { voice, samples })`: the voice path; the keyed write runs the voice's check on every write of the voice slot, holds a learner's voice as a candidate, and refuses it while locked (`engram/twin/voice/invalid`, `engram/twin/voice/locked`).
- `readVoice(plane, actor, at)`: the actor's own voice only; `Plane.voiceLock`, `Plane.lockVoice`, `Plane.seeVoiceNotice`: the lock, a governance act of the person or their delegated agent, an agent's change a notice until seen.
- `voiceDraftPrompt` and `VOICE_LEARN_INSTRUCTIONS`, `VOICE_DRAFT_SYSTEM`: the words a model is shown; `voiceStyleMark`: the stylometry's mark of a draft (Doppelganger's `style_match`, ported), never a block.

## Ask the twin (card TW13)

ADR 0063 decisions 6 to 8 as code, in `src/plane/twin.ts` (ADR 0068). No model is called.

- `twinEvidence(plane, asker, person, question, at, { valid_at? })`: one `Plane.read` as the asker, never as the person, narrowed by `TWIN_ASK_WITHIN(person)` to the items the person owns when the read is judged and to what the read filter admits (`ReadWithin.admitted`), so the read event counts and names exactly what it returns. Returns `{ evidence, event }`.
- `TwinEvidence`, `TwinEvidenceItem`: the answer's shape (Zod): `outcome` (`evidence` or `refused`), the person, the asker, the read id, the times, the disclosure line, the refusal or null, and per item its id, version, scope, class, kind, standing (`standingOf`), profile fact's facet and key, content, confidence, validity, rank and score, `admitted_by` (`membership` or `grant`), rule, grants used as the asker is shown them, and the admitting grant.
- `arrangeEvidence(read, asker, person)`: pure, the read's items arranged as evidence in rank order.
- `TWIN_DISCLOSURE`, `TWIN_REFUSAL`, `twinDisclosure`, `twinRefusal`: the two texts, with `{person}` and `{asker}`; the refusal is the same for not shared, nothing that matches and no such person.
- `twinAsksOf(events, person)` and `readAskedOf(event)` (card TW13's review): every ask of a person's twin, evidence or refused, from the log's own record, whose reason ends `; asked of <person>` (`ReadWithin.logOwner`), a clause the asker is never shown (`shownReadReason` drops it); each with its asker, time, items and the trimmed reason, for card TW14's owner's record.
- `questionTerms(question)`, `QUESTION_STOP_WORDS`, `QUESTION_MAX`: the words a question is matched on (punctuation and stop words dropped, unless nothing else remains); the question is never recorded.

## The owner's record (card TW14)

ADR 0063 decision 10 as code, in `src/plane/disclosures.ts` (ADR 0034's and ADR 0047's amendments of 2026-12-08). A pure projection: no table, no event field, nothing appended.

- `disclosures(deps, actor, at, { item_id? })`: the actor's own record of what was told to whom, over the log, its explanation rows and the attestation rows; answered only from the actor's own person context (its agent under its id too); one item's record answers alike for an item not the actor's and one never held. `disclosuresShownTo(viewer, events, view, explanations, rows, query)` is its pure core.
- `DisclosureRecord`, `DisclosureEntry`, `DisclosedItem`, `DisclosureVerification`: the shapes (Zod). Each entry is a read through the owner's grants or an ask of the owner's twin (and, from card TW17, an answer): the reader, the time, how the reader was verified, the outcome, and each of the owner's items as it stood when read, with its rule, the grant that admitted it and whether that grant holds now.
- `readShownToOwner(owner, event, explanations, ownerOf)` (`src/visible.ts`): the rule naming what of a read its items' owner may see, apart from the timeline's `eventVisibleTo`, which is unchanged: a plain read's grant-admitted items, an ask's every item, never the reason, counts, other items, scores, ranks or question.
- `verificationOf(event, rows)` (`src/plane/attestations.ts`): how another actor's act was verified, never by which credential.
- `twinAnswerEntries(events, owner, asks?, current?)`: card TW17's recorded answers in the record, each an entry of kind `answer` at its place in the log, joined to the ask it answered (its cited items as that ask's entry shows them, its asker verified as the ask was) and carrying what the twin said (`answer`: the record's id, path, text, cited ids and model).
- `checkCitations(evidence, answer, structured?)` (`src/twin/citations.ts`, card TW17): pure. Whether prose a model composed from an ask's evidence may be given: every cited id in the evidence, a loose citation (another case, a partial id, a quoted title) recovered only on a single match after GBrain's cite-render, each uncited sentence marked `[inference]`, and prose with no sentence outside an inference mark citing the evidence the one refusal; the reply's own citations list decides nothing and a difference is a warning.
- `checkReply(evidence, reply, { question })` (card TW17's review fix pass): `checkCitations` on the answer, then each gap (kept when it cites the evidence or is in the question's words) and each conflict (kept when its items are in the evidence and its note cites one); a claimed review (`REVIEW_CLAIM`) anywhere is the refusal.
- `twinUnansweredAsks(deps, actor, at)`: the asks of the actor's twin by others with no answer yet, the newest first; none to anyone but the person.
- `twinAskEvidence(deps, actor, readId, at)` and `answerTwin(deps, actor, request, at, render)` (`src/plane/twin-answer.ts`, card TW17): the responder's core. The evidence of a colleague's ask of the actor's own twin, each item kept while it still stands for the asker, read from the log with no event; and an answer decided by `checkCitations`, rendered by an injected renderer (card TW15's label and stamp), held at `twinAnswerHold` (card TW18's seam, nothing held yet) and recorded as one model item of the person's own scope through the write gate, its reason carrying words only it writes (`twinAnswerIn`). An answer not recorded active is not given.

## Ask the person (card TW16)

ADR 0063 decision 8's last sentence as code, in `src/plane/ask.ts` and `src/plane/ask-mark.ts` (ADR 0053's amendment of card TW16). No side table: a question is an item, and its state is the approval queue's projection.

- `Plane.askPerson(asker, person, question, at)`: one `write` event under `engram/ask/open` of a candidate of kind `external` in the person's scope, owned by the person, its provenance naming the asker, kept in the log alone (no store record). Its own gate, `askRefusal`: an approval block whose route for the person's scope names `owner` (`engram/approval/off`, `engram/approval/route`), at most `ASK_OPEN_LIMIT` open questions per asker and person (`engram/ask/limit`), the content guards and the injection screen as for any write. Nothing about the person's items is read. `ASK_QUESTION_MAX` and an ask of oneself are `InvalidCallError`.
- `Plane.answerAsk(actor, askId, { note, class?, expires? } | { item_id, expires? }, at, { delegated? })`: the owner's note through the write gate, granted to the asker (`ASK_ANSWER_SECONDS` by default), or a grant of an item they hold through `changeGrants`; then one `retire` under `engram/ask/answered` naming the answer (`answerIn` reads it). Refused, one event: `engram/ask/unknown` to anyone but the owner (as for an id never held), `engram/ask/source`, `engram/ask/delegated`, `engram/approval/no-request`, `engram/approval/expired` (recorded as the expiry).
- `Plane.refuse(..., { delegated? })` declines one, its reply in the reason (`replyIn`); `Plane.asks(actor, at)`: the asker's own questions, each with its words, state, answer or reply; `Plane.approvals` shows a question to its owner alone, with `ask: { asker, question, held }`.
- `isAsk`, `askOpening`, `mayBeAsk`: the log's own mark, read by the promotion gate (`engram/ask/promote`), the write gate (`engram/ask/write`) and offboarding, which erases a leaver's questions wherever they stand.

## The twin interview (card TW9)

The fixed work interview that builds a person's profile from their own answers (ADR 0021's promise, ADR 0063 decisions 4 and 12). Pure but for the two entries, and no model anywhere.

- `INTERVIEW`: the script as data, eight topics and thirteen questions, each with the facet and a key card TW6 suggests (`SUGGESTED_KEYS`), one answer or a list, a hint (on `collaborators` and `writing`, to keep other people out of the answer), a `why` and a soft length in words; every question under `QUESTION_WORDS_MAX` words (Employee001's loop, MIT; three questions worded after twin-me-up's probes, Apache-2.0). `interviewQuestion(id)` finds one.
- `interviewFact(question, typed)`: the typed answer as its fact, verbatim (trimmed; a list split on lines, blank lines dropped), a skip when nothing was typed, invalid with the record's problem otherwise.
- `interviewStateOf(read, person)`: the interview from one narrowed read (`interviewWithin`: the person's scope and own items, semantic, with origins and held candidates, and no budget). Each answer is placed by its class from the log (`classOf`, as the profile's standings are): the person's own (confirmed, adopted, or held and waiting), or the twin's guess (inferred, active or held), so a model's held answer never stands for the person's. With each answer, who reads it through a live grant; what the twin knows by facet; the finish line (`interviewFinish`); and `share`, the first confirmed answer to suggest granting.
- `replaceTarget` and `withAnswer`: which earlier answer a re-answer replaces (the writer's own kind and status: one confirmed answer, one held answer per question and writer, one guess per status; a person's answer never rewrites a guess, nor a guess the person's answer), and the state after a write. Card TW7 makes keyed supersession a rule in core.
- `readInterview(plane, actor, { at })` and `answerInterview(plane, actor, { at, question, answer, candidate?, seen?, newId })`: the routes' entries. One narrowed read as the person; for an answer, one `Plane.write` of the fact in the person's scope at the actor's source, so a person's typed answer is `user` and lands confirmed, and an agent's is `model`, the twin's guess. Outcome `unchanged` (the same words: nothing written, grants standing), `conflict` (`seen` no longer names the earlier answer: nothing written) or `written`, with `dropped`, the live grants the new version does not carry (a grant was consent to the old wording; the write's reason says so, plane/write.ts). One person's answers are taken one at a time in a process. An actor that is no person, an unknown question or an empty answer is refused before the log is touched.
## Keyed slots (card TW7)

A profile fact's slot is its owner, scope, facet and key, compared exactly (ADR 0063's amendment of card TW7). Whether a key holds one fact or a list is data: `FACET_CARDINALITY` and `KEY_CARDINALITY`, read by `cardinalityOf(facet, key)`.

- `writeFact(deps, actor, request, at)`: the keyed write, the one entry `POST /twin/facts`, `engram write --facet --key`, `twin_fact` and `memory_write` with a facet call. The slot's owner is the person the actor is, or whom its import actor `import:<person>` imports for; any other actor is refused. Each step is one write through the gate in its own write-queue slot (`plannedWrite`), the slot's words appended to the reason the gate gives. Guarantees: only the slot's owner, user-sourced, ends the slot's facts: their own confirmed facts in the new fact's window (or each named one of a list) by card L6's close, and anything else of a single-valued slot whenever it starts (closed when it started before, retired otherwise), each end its own event, re-planned on the item as it stands; a predecessor that held model, compaction or external content is ended with no lineage link, so the correction stays grantable (`heldUntrusted`), and the correction records it in its provenance ref (`correctsOf`), which the profile and the export show; a value that only restates a guess (case, spacing, punctuation) is no correction; a case card L6 sends to review writes nothing but one deny event that says why (`SLOT_REVIEW_ID`); a value the slot holds writes nothing and appends no event (`unchanged`, a success); the commit checks the slot again under the log's lock (`PlannedWrite.recheck`), so a write on another handle makes it stale and it is planned again, at most `SLOT_ATTEMPTS` times (`SLOT_STALE_ID`); anyone else's write may not start in the future, and its update waits as a candidate naming in its lineage what it would replace, which owner acceptance cannot put into the slot (`slotAcceptRefusal`, `SLOT_ACCEPT_ID`); the person's own write retires the pending proposals it answers. After any sequence of keyed writes, on one handle or two, a single-valued slot has at most one open window at any time (`test/property/slots.test.ts`, `test/unit/twin/slots-review.test.ts`).
- What a grantee reads: a closed fact keeps its grants and its window, so a grantee of a superseded fact reads nothing of the slot now and still reads the old value at a past `valid_at`, through the closed version's grant. Grants are not carried to the new fact (ADR 0063, decision 11: no standing share); the answer's `grants_not_carried` names them.
- Grant a facet (card TW12, `src/twin/grant-facet.ts`): `planFacetGrant(deps, actor, request, at)`, the actor's own facts of the facet each judged by `judgeGrantChange` (the checks `Plane.changeGrants` runs, in its order, without committing), what it will change and what it cannot with each rule, and a digest; the plan itself appends no event (a route with a store folder named runs the store's sweep and adoption first, which may append theirs); closed facts only with `include_closed`, each marked; `revoke: <holder>` removes every grant to one holder. `grantFacet(plane, deps, actor, act, at)`, one `Plane.changeGrants` per planned fact naming the version the plan read (`engram/grant/stale` when it moved on), each its own event; a refusal does not stop the rest, a thrown store failure does; `skipped` and `not_planned` say what it did not touch and why. No standing rule: a fact filed later is never granted by it.
- `proposeFact(fact, open, context)`: the proposal, pure, in Memobase's format (append, update, abort) with Distilly's rule; `mergeActionLine` and `parseMergeAction`, the line form and its parse, ported. `waitingProposal(candidate, returned)`: what a waiting candidate would do to its slot, which the profile's `waiting` entries carry.

## Test

```sh
pnpm --filter core exec vitest run          # the whole package
make test-invariants                         # the eleven invariants and the stateful model, against the real Plane
make test-one T=packages/core/test/unit/plane/write.test.ts
```

The tests are in layers (`docs/conventions/testing.md`): `test/unit/` (pure functions and the Plane on the fake store), `test/property/` (the invariants, with fast-check; `invariants.test.ts` is owned by the lead and never skipped), `test/replay/` (the log rebuilds the same state), `test/db/` (the `Db` contract on SQLite and on an embedded Postgres started by `test/db/global-setup.ts`; `ENGRAM_PG=skip` skips it, `ENGRAM_PG_URL=<url>` uses a server you name), and `test/counterexamples/` (card E2.7's characterisation tests of the trust gaps). `test/helpers/failpoint.ts` fails a step by name for the crash-window tests.

## What is next

The first absorb plan's cards that land here all merged on 2026-11-21 and 2026-11-22 (E2.8 to E2.13, E1.4 to E1.6, L5 to L7, D1 to D3, E8.12 to E8.14, E9.8, X15). What they left open:

- `Plane.distill` as one call, and the `/distill` route (backlog); retirement of an admitted procedure on drift (card D4).
- The latency findings of X15 (whole-table scans on every write and read, `docs/tasks/backlog.md`), unoptimised before the `prereg-v1` tag and during H1's runs.

From the second absorb plan ([`docs/tasks/absorb-plan-2.md`](../../docs/tasks/absorb-plan-2.md)), none merged yet: determinism guards (no clock or randomness in core, E0.7), Quint traces replayed against the Plane (E1.8) and the two erasure gaps the Quint model found (E1.7), the chain on every writer (E1.9), the policy options the plan needs, all absent by default (E2.14), provenance across rewrites, closes and imports (E2.15), the content guards' three gaps (E2.16), the first rule that excluded an item (E2.17), preset properties proved with Cedar (E2.18), an approval queue (E2.19), consent at the write gate (E9.12), crypto-shredded erasure (E9.11, E9.13), and a safety scan of procedures at admission (D5). None of them bumps `schema_version`.

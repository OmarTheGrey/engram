# ADR 0063: The employee twin: built on the plane from the person's own words, asked as the asker, disclosed, and never a model of its own

Status: accepted, 2026-12-05, by the orchestrating session under the lead's instruction of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"); the lead may overturn it. Decision 5 limits what an agent may do alone and decision 14 names what waits for the lead.
Deciders: drafted and accepted by the orchestrating session under the lead's delegation, from the research of 2026-12-05 (`docs/research/twin/`)
Supersedes: nothing. It builds on ADR 0021 (person and role scopes, grants, handover), ADR 0004 (provenance and source trust), ADR 0034 (a grant change is the owner's governed write), ADR 0042 (verified actors), ADR 0049 (owner acceptance), ADR 0052 (consent), ADR 0053 (the approval queue), ADR 0060 (the MCP agent profile and delegated authority) and ADR 0037 (absorption). It lifts, for mechanisms only, the roadmap's deferral of "legal and consent design for workplace twins".

## Context

The lead asked on 2026-12-05 for research, from the literature review and the web, and for cards "to build and enhance and make the twin part of the product absolutely perfect, functional and impressive", to "enable employee digital twinning", finding "repos that do that" and deciding whether to "fully integrate them into our repo or build our own solution with the best of all current offerings".

Six studies were made that day and are in `docs/research/twin/`: what Twin has today (`01-current-state.md`), what the literature review already knows (`02-litreview.md`), the open-source projects (`03-open-source.md`), the commercial products and the law (`04-products-and-governance.md`), the 2024 to 2026 papers (`05-papers.md`), and ingestion and interop (`06-ingestion-and-interop.md`). Forty-three reading notes were added to `docs/readings/litreview/`. Every number below is from those files.

What they found, in brief:

- Twin today is a governed memory per person and nothing on top of it. It has the scope split, grants, consent opt-outs, offboarding, crypto-shredded erasure with a signed receipt, export and import. It has no profile, no interview, no ingestion of a person's work, nothing that answers a colleague, no record the owner can read of who was told what, and no demonstration (`01-current-state.md`, gaps G1 to G8).
- Most of what an agent learns about its person can never be shared: agent-written content is `model`, and the plane refuses a grant for good on anything that ever held model, compaction or external content (`packages/core/src/plane/write.ts`; ADR 0021, decision D4).
- The products that demonstrate well (Viven, Twin1, Read AI's Ada, Microsoft's internal DigitalMe) answer colleagues as the person, cite sources and draft in the person's voice. None documents a reason per decision, an erasure receipt or a person and role split at offboarding (`04-products-and-governance.md`, feature matrix).
- No open-source project is both permissively licensed and able to sit under the plane. Honcho, Khoj and WeClone are AGPL-3.0; screenpipe has moved to a commercial licence; Second Me (Apache-2.0) builds the twin by fine-tuning and has had no push since 2025-09-30; Memobase and Honcho decide merges inside themselves, where the plane cannot see them (`03-open-source.md`).
- The literature warns against the obvious design. A twin given a person's full survey answers scores 0.748 against 0.734 with no persona at all, and correlates with its person at r = 0.197 (2509.19088). Memory extraction raised one model's sycophancy from 5.7 percent to 41.2 percent (2606.10949). A meeting delegate stayed silent when it should in 35.6 to 81.7 percent of cases (2502.04376). Prompting does not stop inferential leaks: 13.0 to 33.4 percent remain under privacy prompts (2610.34640). An audience rule applied before context admitted 0 of 79 forbidden facts (2608.17148).
- The law that binds a text twin today is the AI Act's Article 50: people are told they are dealing with an AI, and generated text is marked. Consent is rarely a valid basis in employment, a works council has a say where a system can monitor, and a regulator has fined an employer for keeping a leaver's mailbox answering (`04-products-and-governance.md`, governance findings; notes `eu-ai-act-twin-transparency.md`, `gdpr-employee-twins.md`, `works-councils-ai-codetermination.md`).

## Decision

1. **What the employee twin is.** A person's governed memory with five things on it: a profile the person can read and correct, a way to feed it from the person's own account and work, a way for a colleague to ask it, a way for a role to outlive its holder, and a record the person can read of everything it told anyone. It is the person's tool. It is not a clone, a model or an avatar.

2. **Build it on the plane; integrate no twin engine.** Every read and write of a twin passes `Plane.read` and `Plane.write`, and core still calls no model. Small parts are ported under ADR 0037, each by its own card with the licence reread at the commit taken from: the facet names and the interview loop of Employee001 (MIT), the profile topics and the append, update or abort proposal format of Memobase (Apache-2.0), the merge rule of Distilly (MIT: append, never overwrite, a conflict goes to the person), and the voice profile and disclosure rules of OpenExecutive (Apache-2.0). Honcho, Khoj, WeClone and screenpipe are read for ideas only. Letta and Mem0 stay stores behind the adapter contract.

3. **No fine-tuning, no continuous capture.** A model's weights cannot honour a grant, expire, be explained, or be erased one item at a time, so no twin is trained on a person. Nothing records a screen, a microphone or a meeting. A twin takes in only what its person hands it.

4. **Authorship decides what can ever be shared.** An ingested span is one of four things, and its kind follows:

   | Span | Kind | Can be granted | Can enter a role scope |
   |---|---|---|---|
   | the person's own words, verbatim | `user` when typed to a user-sourced surface, `import` when taken from an export | yes, once the person accepts it | by promotion with review |
   | a deterministic statistic over the person's own records | `tool` | yes | under review |
   | words another person wrote | `external` | never | never |
   | a model's output: a summary, a paraphrase, an inferred preference, a style card | `model` | never | never |

   A verbatim span of the person's own text that a model only selected may be written as `import` when, and only when: the run is the person's own (a user-sourced actor, by card TW1's rule that an import keeps its importer's source); a pure check in core finds the content equal, character for character, to the span of a record the person authored; the selecting model is named in the provenance; the row lands as a candidate; and the person accepts it. Third parties' words in a person's mailbox therefore never reach an item that can be shared.

5. **A guess becomes a fact only by the person's own act.** A model-written statement about the person stays `model` and private until the person confirms it. Confirming is the person's own user-sourced write of that text as a new item, the proposal retired, the link between them kept in a side table and in the event's reason and not in lineage. A person at a terminal could always retype a sentence; the confirm act makes that honest by recording where the sentence came from. Because confirming mints the person's own statement, it is content and not governance: ADR 0060 records what an agent writes as the model's, so an agent holding delegated authority cannot confirm on its own. Over MCP the tool asks the person through the client (the protocol's multi round-trip request) where the harness supports it, and otherwise answers with the command the person runs. This is the one act of Twin an agent cannot finish alone, and it is so by the meaning of the act, not by a missing tool. A policy option may allow delegated confirmation; it is absent by default and its acts are attested as delegated and counted apart.

6. **A twin is asked as the asker, never as its owner.** `twin_ask` reads through `Plane.read` with the asker's own actor, so only the owner's grants to that asker, and the role and team items the asker may read by membership, can be returned; it then keeps the named person's items. It never reads with the owner's rights and filters afterwards. The asker must be verified (ADR 0042): a self-asserted actor under `--insecure-loopback` is refused.

7. **Evidence first, prose second.** The default answer is evidence: the admitted items with their ids, the rule that admitted each, and a disclosure line, with no model called; the asker's own agent writes any prose. The answer mode that composes prose runs in a harness package with an injected model, must pass a citation check in core (every cited id is in the evidence; an answer with no citation becomes the refusal), speaks in a disclosed third person ("Dana's twin: according to Dana's note of 3 November"), relays what was recorded and declines to predict what the person would think or decide, and answers only when addressed.

8. **A refusal reveals nothing.** To the asker, "not shared with you", "nothing known" and "no such person" are the same words. The owner's record says which it was. Every refusal offers to ask the person, and an asked question lands in the owner's approval queue (ADR 0053).

9. **Every answer is labelled.** A twin's answer or draft carries a plain line saying that an AI twin wrote it and that the person did not review it, and a structured stamp (the read event, the cited item ids, the model, a generated flag). The label cannot be turned off for anything that leaves the owner. No invisible marks are put into text.

10. **The owner sees what was told to whom.** The owner of an item may see each read by another actor that returned it: who, how they were verified, when, which items, through which grant. The asker's question is the asker's and is shown to the owner only when the asker sends it by asking the person. Card TW14 writes the amendments this needs to ADR 0034 (decision 9) and ADR 0047 (decision 4).

11. **A profile is a convention, not a schema.** A profile fact is a semantic item whose content is a structured record with a facet from a closed list (identity, expertise, projects, people, decisions, preferences, tone, boundaries, employment), a key and a value. Grants stay one item at a time, with a class and an expiry; "grant a facet" is one governed act that makes many grants, each its own event. No standing rule shares future items. No card of this plan bumps `schema_version`: plane-owned metadata goes in side tables, as ADR 0038 did, because a bump moves the registered cassette keys. New policy options arrive together in one schema-only card, TW39, additive and absent by default (ADR 0002, decision D2).

12. **Two tracks.** What a role needs (practices, decisions, contacts, the usual answers to the usual questions) is stated by the person, in an interview at handover if not before, and lives in the role scope, which passes to the successor. How the person works (style, preferences, boundaries) lives in the person scope and is erased with it. An agent cannot move the second into the first.

13. **What an employer may do.** An employer never reads a person scope, a profile, a voice profile or the record of what a twin told anyone. A twin is not used to evaluate its person: a read that declares evaluation as its purpose is refused on person-scope content, even through a grant. A leaver's twin stops answering on the last day; for a window of thirty days by default and ninety at most, a question about the leaver gets the successor's name and nothing else. Where the leaver cannot offboard, an actor the policy names may complete it (the role handed over, the person scope erased), with a stated reason, and may read nothing on the way. No twin outlives its person as that person. These are mechanisms; none is a statement that a deployment is lawful, and the fields only a controller can fill (a lawful basis for each purpose, a consultation, an agreement) are left as fields.

14. **Text only, and no evaluation without registration.** Twin holds no voice, face or likeness. A later likeness feature would need its own ADR and, at the least, a separately signed licence naming specific uses, revocation that takes effect at once, no assignment to an employer, and destruction at departure. Measuring a twin's fidelity or leakage is a new benchmark: card TW37 writes three proposals into the pre-registration's section of proposed amendments, and none runs until the lead registers it. No card of this plan moves a registered preset, condition, config or result; every new policy option is absent by default and from every registered preset; `packages/pi-package/profiles/twin.yaml` does not change while the members' dogfood runs.

## Alternatives considered

- **Adopt a twin engine (Second Me, Honcho, Memobase) as the store or the builder.** Rejected. Their licences, their training of weights, or their merges made out of the plane's sight each break a rule this project is built on; and none has a permission model stronger than the plane's own (`03-open-source.md`, "Build or integrate").
- **Let the twin read as its owner and trust the model to hold back.** Rejected. It is what the products do, and the leak then happens in the model's answer, after the read filter. The papers measure that leak and show that prompting does not close it (2610.34640, 2607.05318).
- **Lift the rule that model content carries no grants once the owner has reviewed it.** Rejected in that form. The rule stays whole; decision 5 gives the person a way to state the same thing in the person's own name, recorded as such.
- **Allow delegated confirmation by default**, as ADR 0060 allows a delegated grant. Rejected as the default: a grant shares what already exists, a confirmation creates the person's statement, and the literature on authority bound to origin reports 0 successful attacks in 4,032 trials only where authority comes from the origin of an act and never from a token the same session asked for (note `2606.24322-origin-bound-authority.md`). The option exists for a deployment that wants it.
- **Facet and topic fields on the item and the grant.** Rejected for now: a schema change with a version bump while registered runs are keyed on the version. ADR 0052 already declined a topic field.
- **An employer-owned twin that keeps answering after its person leaves** (the "emeritus" model). Rejected for person content, and accepted in substance for role content, which is what the role scope already is.

## Consequences

- The plan is `docs/tasks/twin-plan.md`: forty-two cards, TW1 to TW42, each a file in `docs/tasks/`. Cards TW8, TW13, TW14, TW16, TW20, TW27, TW28, TW38 and TW40 each write the ADR or amendment their mechanism needs; this record is the frame they fit.
- ADR 0021's promise of an interview template is kept by card TW9.
- The backlog's parking of ingestion until after Gate D is lifted for the person's own exports (cards TW21 to TW26), which add packages and commands and change no path a registered condition reaches.
- `MIT-0` (MIT No Attribution) is treated as within the MIT family for ADR 0037's purposes; card TW22 writes that into `docs/conventions/absorption.md` when it adds the first such dependency.
- Changing a decision here needs a new ADR that supersedes this one and a `decision` log entry.

## Sources

- `docs/research/twin/01-current-state.md` to `06-ingestion-and-interop.md`
- `docs/readings/litreview/`: the notes named above, and `repo-employee001.md`, `repo-memobase.md`, `repo-distilly.md`, `repo-openexecutive-voice.md`, `repo-honcho.md`, `repo-second-me.md`, `repo-viven-twin1-employee-twins.md`, `repo-ms-digitalme-agent365.md`
- `docs/log/2026-12-05-twin-plan-decision-build-on-the-plane.md`

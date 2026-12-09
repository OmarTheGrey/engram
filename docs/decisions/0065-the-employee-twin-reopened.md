# ADR 0065: The employee twin reopened: ports from any licence, bounded sidecars, showpieces in the product, and the plane still deciding every read and write

Status: accepted, 2026-12-05, by the orchestrating session under the lead's instruction of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me") and the lead's words of 2026-12-05; the lead may overturn it.
Deciders: drafted and accepted by the orchestrating session under the lead's delegation, from `docs/research/twin/07-integration-reopened.md`
Supersedes: in part, decisions 2, 3 and 14 of ADR 0063, as decisions 2, 3 and 4 below say. ADR 0063's other decisions stand. It builds on ADR 0064 (any open-source licence, its terms kept on record) and ADR 0037 (the modes and the register).

## Context

ADR 0063 chose, on 2026-12-05, to integrate no twin engine (decision 2), to train no model on a person and capture nothing (decision 3), and to keep Twin to text (decision 14). Part of the reason was ADR 0037's licence list: Honcho, Khoj and WeClone are AGPL-3.0, and screenpipe is under a commercial licence. The same day the lead wrote: "licenses and stuf are no object since this is a student project with no regard to commercial licenses or otherwise this is purely a PoC of waht is possible so if theres some open source project we can make use of go for it, and the code freeze is unnecessary if we need to edit anything for maximum benefit go for it and document it for reference, i want this to be impressive and perfect from all possible angles to ace my grad project please be optimal and always go for maximum functionality and impressive feats". ADR 0064 records the licence answer.

`docs/research/twin/07-integration-reopened.md` re-read twenty-four projects that day under that instruction, with eighteen new reading notes. What it found, in brief:

- Most "ideas only" verdicts become concrete ports of small parts; three become running integrations (OpenClaw, Hermes Agent, and bounded sidecars: screenpipe under its research terms and a LoRA trainer); a few stay at nothing (memU, OpenRecall, Zep's repository, mem0ai/openmemory, Supermemory's engine, Khoj, the LLM Twin course).
- Honcho cannot be run as a store under a provable erasure: its own documentation says peers and single messages cannot be deleted and that session and workspace deletion completes in the background with no signal; on Windows it also needs Postgres with pgvector, which the embedded Postgres tarball for Windows does not ship.
- Speech, a local model and a person graph are cheap on Windows without Docker: `sherpa-onnx-node` 2.0.3 (Apache-2.0) runs speech in the Node process, `node-llama-cpp` 3.22.4 (MIT) runs a GGUF model in process, and the inspector already depends on `@xyflow/react` 12.12.1 and dagre.
- A component that holds a person's data in a form the plane cannot filter or erase item by item (a graph store, adapter weights, a capture store, a voice file, an outside runtime's transcripts) is safe only if it is bounded: fed only from what is already shareable to every reader it serves, or kept for the owner alone, and deleted whole at offboarding, with that bound on the erasure receipt.
- The showpieces that buy the most per week are the ones that put the thesis on one screen: the governed and ungoverned twin side by side, a live red-team of the twin, the person graph with a time slider, a local model so everything runs with no key, and a spoken twin on the laptop's CPU.

## Decision

1. **The plan grows by seventeen cards, TW44 to TW60, as wave 6, "Showpieces and integrations"** (`docs/tasks/twin-plan.md`, sections 5 and 6), in the report's ranked order: TW48 (a local model), TW50 (governed and ungoverned side by side), TW51 (the live red-team), TW49 (the person graph with a time slider), TW56 (the spoken twin with a preset voice), then TW52 (two twins settle a question, which replaces TW36), TW46, TW47, TW45, TW53, then the rest. The proposal's TW56 is split in two: TW56, the preset voice, on the demonstration path, and TW56b, the cloned voice, after TW45. If time runs short the cut order is the report's: TW58, TW57, TW56b, TW55, TW54, TW60. TW44's content, the licence rule, was done by card LD4 as ADR 0064. TW36 is superseded by TW52.

2. **ADR 0063 decision 2, "integrate no twin engine", now reads: port the best parts from any project, run an outside component only as a bounded sidecar, and integrate Engram into another runtime only as its governed memory.** No twin engine becomes Engram's store, and the plane still decides every read and write. The reopened table:

   | What | From, licence, commit | Mode | Lands in |
   |---|---|---|---|
   | contradiction and invalidation between dated facts, plans kept at their stated time, MinHash near-duplicates | Graphiti, Apache-2.0, `736cc2a1` | port | core, pure helpers (TW46) |
   | reference counting of derived facts (`remove_episode`) | Graphiti, Apache-2.0, `736cc2a1` | port | TW29 |
   | check-digit detectors for identifiers and payment numbers | Doppelganger, MIT, `681ab52c` | port | core's content guard (TW47) |
   | stylometry, the held-out two-choice protocol, seven chat-export parsers | Doppelganger, MIT, `681ab52c` | port | TW19, TW22, TW59 |
   | an answer prompt that cites every claim and lists gaps; citation recovery; a person template | GBrain, MIT, `c880fe22` | port | TW15, TW17; TW6 as a follow-up |
   | a source-indexed extraction prompt and its assent rule; two-source induction with its confidence ladder and triggers; the card's four prefixes; same-person rules | Honcho, AGPL-3.0, `5a6e5235` | port, into a package of its own that declares AGPL-3.0 (ADR 0064, decision 3) | TW25, TW26; TW6 and TW21 as follow-ups |
   | four sensitivity levels and "when unsure, take the higher level" | WeClone, AGPL-3.0, `ebea5e50` | idea (the names and the rule, no code) | TW11, TW20 |
   | the additive extraction prompt's inputs and `linked_memory_ids` | Mem0, Apache-2.0, `cae3d8cd` | port | TW25 |
   | a cap of 15 sub-topics per facet | Memobase, Apache-2.0, `358c16bb` | port | TW6 as a follow-up |
   | reflection on a scratch copy, merged by diff | Letta Code, Apache-2.0, `a3255a7f` | port | TW26 |
   | the heat score that triggers a profile update | MemoryOS, Apache-2.0, `587ed775` | port | TW26 |
   | the LoRA settings of a personal adapter | Second Me, Apache-2.0, `d0e40251` | port | TW57 |
   | the Windows capture decision, exclusions, retention and a stdio OCR helper | omi, MIT, `093c0395` | port | TW58 |
   | statistics for a fidelity proposal | twin-me-up, Apache-2.0, `7d1113c3` | port, when a proposal is registered | `research/` (TW59) |
   | a local model in process | `node-llama-cpp` 3.22.4, MIT | depend | TW48 |
   | speech in and out | `sherpa-onnx-node` 2.0.3, Apache-2.0; Kokoro-82M, Apache-2.0; Moonshine or Whisper, MIT weights; Pocket TTS, code MIT, weights CC-BY-4.0 | depend, weights fetched by hash | TW56 |
   | an A2A facade | `@a2a-js/sdk` 1.3.0, Apache-2.0 | depend | TW52 |
   | a Slack door in Socket Mode | `@slack/bolt` 5.2.0, MIT | depend | TW53 |
   | Engram as OpenClaw's memory | OpenClaw, MIT, `893e9f31` | integrate | TW54 |
   | Engram as Hermes Agent's memory provider | Hermes Agent, MIT, `3de79b08` | integrate | TW55 |
   | a LoRA trainer (Unsloth or LLaMA-Factory) | Apache-2.0 | bounded sidecar | TW57 |
   | screenpipe's recorder and its local API | Screenpipe Commercial License, free for research and educational use | bounded sidecar, run, never copied | TW58, as the alternative to the omi port |
   | an audio watermark | AudioSeal, MIT | bounded sidecar | TW56b |
   | an embedded graph store | Relate, Apache-2.0 | optional sidecar, only if Cypher queries are wanted | TW49 |

   Still not taken, each for the report's reason: Honcho as a store (peers and single messages cannot be deleted; deletion completes with no signal); Khoj (nothing a twin lacks, a second retrieval stack); OpenRecall (omi gives the same under MIT); Zep's repository (it now holds only examples for Zep Cloud); memU (the host agent edits memory files itself, which would bypass the gate); Supermemory's engine (built from a non-public codebase, no Windows binary); mem0ai/openmemory (now a CLI that moves coding sessions); the LLM Twin course (Docker and cloud throughout); MIRIX (its capture client is no longer in the repository); a Supermemory or LongMemory adapter (no per-item delete); a cognee adapter for the twin (it adds store diversity, little twin value); a Teams door (a tenant that allows custom apps and a public tunnel); Airbyte and Nango (the lane is the person's own exports; their self-hosted needs were not read).

3. **ADR 0063 decision 3, "no fine-tuning, no continuous capture", now reads: a personal adapter (TW57) and consented capture with review (TW58) are allowed as bounded components, on the bounds of decision 5.** A model's weights still cannot honour a grant or be erased an item at a time, which is why the adapter is trained only on items whose live grants cover every reader it serves and is retrained, never "unlearned". Capture still never writes an item: it proposes candidates the person reviews.

4. **ADR 0063 decision 14, "text only", now reads: a twin may listen and speak (TW56, TW56b).** TW56 uses preset voices only. TW56b, a cloned voice, is the consenting person's own voice and nobody else's, on the bounds of decision 5, and keeps what decision 14 asked of any likeness: the consent statement names the one use (the twin's answers to colleagues the person's grants admit), revocation takes effect at once, the voice is never assigned to or made for an employer, and it is destroyed at departure. Faces, avatars and video likeness stay out. Decision 14's rule on evaluation stands: no evaluation runs until the lead registers it, and card TW59's proposals are proposals only.

5. **The bounds of every component the plane cannot filter or erase item by item** (the cloned voice, the personal adapter, capture, an outside runtime's transcripts, a graph store, the Slack door's posted answers):
   - it is off unless its owner turns it on;
   - a recorded, revocable consent act by the person comes first: an event with an existing op and a row in card TW45's register, and revoking it stops the component at once and deletes what it holds where its card says so (the voice file, the capture store);
   - it is fed only from what its owner has made shareable to every reader it serves, or has approved for it, and a pure check in core refuses any other feed;
   - it is listed in TW45's register of components, is deleted whole at offboarding, and the deletion report and the receipt say so in the register's wording ("deleted whole", "deletion requested and confirmed by the component" or "unconfirmed"), never "item removed from the model";
   - a cloned voice is only ever the consenting person's own;
   - every spoken or generated output carries TW15's AI label, and nothing is spoken that did not pass TW17's citation check;
   - a component that holds a colleague's credential (a door, an outside runtime) holds only an ask-only key, restricted to asking one owner's twin and refused on every other route where the server binds the actor (card TW45); a conversation on an outside runtime is answered only through the ask surface, as the asker; and an answer goes to the asker alone, never into a shared channel;
   - a component that reads as its owner (an outside runtime's provider) reads only on its owner's own turns, never on a turn another person wrote;
   - a model component (an adapter) is attached to a request only with a token core issued for that asker and time, and is deleted when an item it was trained on is retired, ungranted or erased.

6. **The showpieces are part of the product**, not a separate demonstration. The governed and ungoverned comparison (TW50) and the red-team (TW51) are scenes of the demonstration runner and engineering checks, never a route, a tool or a policy option; the ungoverned arm exists only inside `packages/runner`, never exported from its index, and runs only on a temporary workspace built from a committed synthetic workload, refusing any `--db`, `--root` or `ENGRAM_DB_URL`. The side-by-side scene ends on H1's measured figure (`make h1-figure`) or, before H1's pilot has run, on a line that says so and shows no number. Every scene's live mode accepts only a `local/` model, so no scene can spend. The demonstration path gains TW48, TW49, TW50, TW51, TW52 and TW56, and card TW32, moved after TW52, walks them as section 3's steps 7 to 11, after step 6 and before Dana leaves, with a live mode on TW48's local model beside the cassette mode.

7. **Where code from outside lands.** Copyleft code goes to a package of its own that declares its licence (ADR 0064, decision 3): Honcho's prompts and rules go to `packages/twin-agpl`, which the runner and the pi package load only when a config or a profile names it. Python that must run inside another project's process (TW55's Hermes provider) is its own package folder, `packages/hermes/`, a member of the uv workspace beside `research/`, linted and tested as `research/` is. Python that drives an outside tool (TW57's trainer) runs that tool in its own environment under `.engram/`, as cards B7 and B11 run MERIT and tau2-bench; nothing of it is committed beyond a driver.

8. **What stays, unchanged.** The plane decides every read and write, and core calls no model: a local model, a speech model or a trainer sits in `packages/model`, `packages/runner`, `packages/voice` or a sidecar, injected at the boundary, and `packages/cli` reaches none. A twin is asked as the asker, never as its owner, and a door or a facade maps its caller to a verified actor (ADR 0042) or refuses. The owner sees what was told to whom, through every new surface. The AI label is on every answer, draft and spoken clip. The four acts an agent cannot finish alone stand (ADR 0063, decision 5), and this record adds a fifth: the person's consent to a bounded component (cards TW45, TW53, TW55, TW56b, TW57, TW58). It is the person's own consent to being recorded, voiced or modelled, and no session can give it for them, so a delegated or model-sourced actor is refused; the MCP tool answers the agent that the person gives this consent themselves, with no command to copy. No card bumps `schema_version`: plane-owned metadata, the register of components among it, goes in side tables. No registered byte moves without its proof (the plan's section 4, rule 2). The freeze is lifted (ADR 0063's amendment of 2026-12-05): each card's Guard names the pilot-run code it edits and its `change` log entry records it.

## Alternatives considered

- **Run Honcho or WeClone whole as the twin's engine.** Rejected: Honcho's deletion cannot be proved, and both decide merges or train weights where the plane cannot see them. Their best parts are ported.
- **Keep ADR 0063's decisions 2, 3 and 14 as they were.** Rejected: the lead asked for the most capable and most impressive Twin, and every component the report proposes can be bounded so that no colleague learns more than the owner's grants admit.
- **Make the ungoverned twin a policy option**, so that the comparison runs through the product. Rejected: an option that removes the gate is a route around it; the comparison lives in the demonstration runner only.
- **Clone any voice the operator supplies.** Rejected: a cloned voice is the consenting person's own, after a recorded consent statement with a one-time code.

## Consequences

- `docs/tasks/twin-plan.md` counts sixty pull requests, cards TW1 to TW60 with TW56 in two (TW56 and TW56b), TW36 superseded and TW44 done as card LD4; its sections 2, 3, 4 (rules 4, 8 and 10), 5, 6, 7, 8 and 9 are amended the same day, after an independent review of the wave.
- Card files `docs/tasks/TW44.md` to `TW60.md` and `TW56b.md` exist; of the twelve existing cards the report changes and that are not yet in work, ten (TW11, TW15, TW17, TW19, TW20, TW22, TW25, TW26, TW29, TW35) gain an "Absorbs (added 2026-12-05, ADR 0064)" paragraph with a step, TW32 gains the scenes and a live mode, and TW42 may merge before H5's pilot; the cards in work (TW4, TW6, TW21, TW39; TW3 merged as #249) are unchanged and their later follow-ups are listed in the plan.
- Card TW59 writes the second round of evaluation proposals, U11 to U16, into the pre-registration's section of proposed amendments; nothing is registered, pinned or run, and money is the lead's.
- Changing a decision here needs a new ADR that supersedes this one and a `decision` log entry.

## Sources

- `docs/research/twin/07-integration-reopened.md`
- `docs/readings/litreview/`: `repo-openclaw-memory-plugin.md`, `repo-gbrain.md`, `repo-hermes-memory-provider-interface.md`, `repo-relate-embedded-graph.md`, `repo-honcho-dreamer-and-deletion.md`, `repo-letta-code-reflection.md`, `repo-memory-engines-reopened.md`, `repo-screen-capture-windows.md`, `repo-personal-lora-twins.md`, `repo-local-speech-stack.md`, `repo-graph-viz-react.md`, `repo-chat-front-doors.md`, `repo-doppelganger.md`, `repo-enron-cmu-corpus.md`, `repo-converse-benchmark.md`, `2310.17884-confaide.md`, `2502.09597-prefeval.md`, `2503.09780-agentdam.md`
- ADR 0063, ADR 0064, ADR 0037, ADR 0042
- `docs/log/2026-12-05-twin-plan-decision-twin-reopened.md`

## Amendment (2026-12-05, card TW40): a sixth act

Decision 8's list of acts an agent cannot finish alone gains a sixth: lifting an opt-out its person declared (`engram consent withdraw`, ADR 0052's amendment of 2026-12-05). An agent under delegated authority may declare one for its person, ending within 30 days, but withdrawing one widens what is recorded, so only the person acting as user does it; the MCP tool answers the agent that the person lifts it by their own act, with no command to copy. Marking an agent's declaration seen is the person's act too. Accepted by the orchestrating session under the lead's instruction of 2026-12-03; the lead may overturn it (`docs/log/2026-12-05-tw40-change-review-fix-pass.md`).

## Amendment (2026-12-06, card TW11): a seventh act

Decision 8's list of acts an agent cannot finish alone gains a seventh: lifting a withhold or a pause its person set (`engram withhold release`, `engram resume`; ADR 0069). An agent under delegated authority may withhold an item or a facet, or pause the twin, for its person, ending within 30 days and never at level `sensitive`, since that only narrows who reads; releasing or resuming widens it again, so only the person acting as user does it, and the MCP tool answers the agent that the person lifts it by their own act, with no command to copy. Accepted by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05; the lead may overturn it.

## Amendment (2026-12-08, card TW16): an eighth act

Decision 8's list of acts an agent cannot finish alone gains an eighth: answering, granting for or declining a question a colleague asked its person (`engram review answer`, `engram review reject`; ADR 0053's amendment of card TW16). The answer is the person's word to another person, and an answer by grant shares one of their items; and the question is an outsider's text put in front of an agent that may change grants (finding 1 of card TW16's review), so an agent that could answer could be steered by the question itself; an agent under delegated authority may list the questions (`memory_approvals` shows each with `ask`), but every answer, grant or decline it attempts is refused (`engram/ask/delegated`, `engram/ask/source`), and the skill tells it to let the person answer in the inspector's queue or at their terminal. Sending a question to a person is the asker's content act, which an agent may make for its own person. Accepted by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05; the lead may overturn it.

## Amendment (2026-12-09, card TW62): the fifth to eighth acts are opened

Status: accepted, 2026-12-09, by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05; the lead may overturn it. Superseded in part by ADR 0071 (`docs/decisions/0071-every-person-act-through-the-mcp.md`), on the lead's words of 2026-12-09.

Decision 8's sentence "The four acts an agent cannot finish alone stand (ADR 0063, decision 5), and this record adds a fifth", and the sixth, seventh and eighth acts its amendments of cards TW40, TW11 and TW16 added, no longer hold. Every one of the eight is open to an agent under delegated authority through its MCP tool, with ADR 0071's safeguards (a plan from POST /acts/plan and a confirm token bound to it, the `delegated` attestation and the reason's clause naming the act as the agent's for its person, a notice until seen, the person asked through the client's form elicitation where supported):

- **The fifth, the person's consent to a bounded component** (cards TW45, TW53, TW55, TW56b, TW57, TW58, not built). Their cards are amended to build the consent open to a delegated agent on a plan; "no session can give it for them" and the tool's answer that "the person gives this consent themselves" are withdrawn. A delegated or model-sourced actor is no longer refused as such; a model-sourced one (`--authority model`, a model key, the content actor) still is. What a component's own consent proves beyond the act (a recorded statement, a speaker check) is the card's to keep.
- **The sixth, lifting an opt-out and marking an agent's declaration seen**: `memory_consent_withdraw` and `memory_consent` with `seen`, their routes on the authority side (ADR 0052's amendment of this date).
- **The seventh, lifting a withhold or a pause**: `twin_withholds` with `release` or `resume`, their routes on the authority side (ADR 0069's amendment of this date).
- **The eighth, answering, granting for or declining a question asked of the person**: `memory_approve` with `note` or `grant`, and `memory_reject`; `engram/ask/delegated` is no longer emitted, and the question's words reach the model only inside the memory tag, labelled as untrusted third-party content (ADR 0053's amendment of this date). Card TW62 removes from the skill every line that tells the agent to let the person answer.

The rest of decision 8 stands: the plane decides every read and write, core calls no model, a twin is asked as the asker, and the owner sees what was told to whom.

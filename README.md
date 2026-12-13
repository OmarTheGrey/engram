<p align="center"><img src="docs/brand/engram-banner.svg" alt="Engram, a control plane for agent memory" width="100%"></p>

# Engram

Engram is a control plane above the memory stores of agentic AI. Every memory write is checked against a typed policy, every read is filtered by scope and grants, every decision is logged with a reason, and every recall can be explained.

Three products run on the one plane. **Govern** is trusted organisational memory. **Twin** gives each person a memory, split into a private person scope and role scopes that pass to a successor. **Distill** mines procedures from agent sessions and admits them only after replay validation. The plane is built on [pi](https://pi.dev), the reference harness (ADR [0001](docs/decisions/0001-pi-as-base.md)): pi's extension events are where writes and reads are intercepted. Any MCP harness (Claude Code, Codex, Cursor, VS Code, Gemini CLI, Devin Desktop, opencode, Claude Desktop) reaches the same plane through the MCP server, with `engram mcp install` to set it up and the Engram skill to use it.

The store's own code is not changed: it keeps the bytes, and the plane keeps the metadata (scope, provenance, validity, grants, status). The plane never calls a model. Engram is a graduation project at Egypt University of Informatics, with a thesis attached.

**Where the results stand.** No run on a real model has been made yet; the live runs are the project's last stage (ADR [0054](docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md), its amendments of 13 December 2026): the paid runs in the window of 1 to 14 February 2027, after gate D, each after an interim run on a free endpoint that spends nothing and decides nothing (card PC12). Everything measured so far was measured with no model, or shown end to end on scripted models replayed from cassettes. The [results register](docs/research/results.md) lists every committed result, and the [claims ledger](docs/research/claims.md) gives each claim this README makes its evidence tier.

<p align="center"><img src="docs/design/tui-video.svg" alt="A recorded engram tui session, about 42 seconds: Home, a read and its explanation, the item page, the command palette, a policy test, log verify, and quit with the commands the session ran" width="100%"></p>

<p align="center"><sub>The real terminal interface, recorded by <code>make tui-video</code> on a seeded fixture workspace (about 42 seconds; a viewer that asks for reduced motion sees Home still). The log's random digests in log verify's frame are shown as fixed stand-ins, so the recording is the same on every run.</sub></p>

## Contents

- [Changelog](#changelog)
- [Features](#features)
- [Getting started](#getting-started)
- [The terminal interface](#the-terminal-interface)
- [Other ways in](#other-ways-in)
- [How it fits together](#how-it-fits-together)
- [Research](#research)
- [Repository map](#repository-map)
- [Contributing](#contributing)
- [Links](#links)
- [Licence](#licence)

## Changelog

The latest additions, newest first. Every entry is one merged pull request; the decision records are in [`docs/decisions/`](docs/decisions/README.md) and the step-by-step record in [`docs/log/`](docs/log/).

### 13 December 2026: the live runs move to open-weight models

- **Open-weight models, a new judge, and three registered tests at one seed** (card PC11, ADR [0054](docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md) amended). On the lead's decisions of 13 December the live runs use Qwen4-35B-A3B as M1 and six open-weight models for H4 (Gemma 4 31B, Muse Glimmer 30B, LFM2.5-24B-A2B, Nemotron 3.5 Lightning, Qwen3.5 9B, Nemotron 3.5 Super VL), DeepSeek V4.1 Flash as both judges and as H5's user simulator, and GPT-6.1 Terra for the GateMem reference check, each pinned at 8 bits or better where listed and on a flex tier where it qualifies; nothing runs on a free endpoint or locally. H1 and H2 run on their whole benchmarks as registered tests at one seed (H2's of its primary contrast alone), with three-seed slices for the spread; H4 runs 761 items at one seed and, its power there short, decides nothing; H3 and H5 stay pilots. The design estimates at most 70.20 dollars against a ceiling of 150, the rest held in reserve, and the live runs are the project's last stage: the paid runs from 1 to 14 February 2027, each after an interim run on a free endpoint (card PC12).

### 13 December 2026: the Govern plan revised after review

A revision of the plan below, not yet built: nothing in it exists in the code today, apart from card GV45, the team-memory benchmark, in build on its own branch. Four independent reviews (product, systems, security, research) read the plan, the cards and the code; ADR [0073](docs/decisions/0073-the-govern-plan-revised-after-review.md) records the revision, and section 16 of [`docs/tasks/govern-plan.md`](docs/tasks/govern-plan.md) lists every change and the review it came from (cards GV1 to GV48).

- **Corrected:** no write lowers a label (a lower is one governed override) and a copy of content the writer may read keeps its label; clearance follows membership; the confidentiality claim is stated as noninterference outside a declared list of fields, under an option; the sentence gate becomes a measured prototype in the gateway with no check route; the deadline bounds the whole call; the guard caps its result and runs no adoption on its route; read events are rolled up and compressed under any erasure mode.
- **Added:** a stated workload and an open-loop harness for the proposed service level; the guard before every model call and an OpenAI-shaped gateway; the audience of an answer; policy and membership changes in the hash chain; a directory import; filling a team's memory from its documents; asking for access; a ten-minute install; a team-memory benchmark with sensitivity labels, a row-level-security baseline and an automatic judge check.
- **Cut or moved:** the object-store adapter, trimming the live log and the in-browser policy editor are cut; voice moves to February 2027 and gates nothing; cloud storage is optional backlog, so testing storage on cloud is answered by the design and by tests on this machine, and by a live cloud run only if a backlog card is done.
- **Closed:** the questions held for the lead, on the lead's words of 2026-12-13; what only a person can do is listed in the plan's section 14.

### 13 December 2026: the Govern plan

A plan, not yet built: nothing in it exists in the code today. After the project's feedback meeting, Govern is planned as a real-time memory guardrail for team AI ([`docs/tasks/govern-plan.md`](docs/tasks/govern-plan.md), ADR [0072](docs/decisions/0072-govern-the-real-time-memory-guardrail.md), cards GV1 to GV30).

- **Planned:** one guard call ahead of the model with a deadline that gives up recall and never confidentiality; a sensitivity label on every item and a clearance per reader and purpose; a demonstration on a local model with no instruction, with an instruction and with the guard; ask a team; sealed and compressed log segments, a cloud database and an object store; a local speech loop.
- **Proposed, for the lead:** a service level of 50 ms at p99 for the guard's own added time with 100,000 items in reach, three new pre-registration arms, and whether H3 and H5 leave the pilots. Until the lead says otherwise, the Twin and Distill cards not yet started take no new work.

### 9 December 2026: round 3 of the Twin cards, on post-dogfood

Round 3 of the lead's Twin cards and five cards handed to a team member, merged into the branch `post-dogfood`, not main. Main stays at `499be982` while the team runs the dogfood; `post-dogfood` joins main when the dogfood ends. The lead's rule for the round: the MCP is Engram's main interface, so every capability is an MCP tool, and every act that was the person's alone can now be completed by their agent under delegated authority, on a plan, attested as delegated, and left as a notice to the person.

- **Every person act through the MCP** (#310, card TW62, ADR [0071](docs/decisions/0071-every-person-act-through-the-mcp.md)). The eight acts earlier cards left to the person (confirming a guess, withdrawing an opt-out or marking an agent's declaration seen, releasing a withhold or resuming after a pause, answering, granting for or declining a colleague's question, importing or staging their own words as theirs, making a key of theirs, and a declaration or withhold beyond the agent's 30-day bound) can be finished by their agent through `engram mcp`. Each is two calls, a plan in the plane's words (`POST /acts/plan`) and the act on its confirm token; the event is attested `delegated`, its reason names it as the agent's act, and it stays a notice to the person (`twin_notices`, `engram notices`, the twin profile) until they mark it seen. `--authority model` and `--tools c7` are refused as before.
- **The twin answers in prose, under a citation check** (#306, card TW17). The person's own pi session or an MCP client's model composes an answer from the evidence a colleague's ask was given; core admits only citations of that evidence, marks every uncited sentence as inference, and turns prose that cites nothing, or claims the person reviewed it, into the twin's one refusal. Every answer carries card TW15's AI label and stamp, now on `POST /twin/ask`, `twin_ask` and `engram twin ask` too, and appears in the person's record of who was told what. The plane calls no model.
- **Hold for the owner** (#312, card TW18, ADR [0053](docs/decisions/0053-approval-queue-as-a-projection.md) amended). A person marks a facet or an asker review-first; the twin's answer that touches it waits in their queue, and they release it, edit it or decline it before the asker sees anything, and then only a copy of the text, never the item. `engram twin hold`, `held` and `delivered`, the MCP tools `twin_hold`, `twin_held` and `twin_delivered`, the terminal's queue and profile, the inspector's held answers.
- **The voice profile** (#308, card TW19, ADR [0070](docs/decisions/0070-the-voice-profile.md)). How a person writes their own work mail, as one checked fact of their person scope, ported from OpenExecutive with Doppelganger's stylometry; an agent learns it as a guess, the person confirms or locks it, and every draft in that voice is labelled as an AI twin's. Only the person reads it, unless they grant it; no one drafts as them but them.
- **Ask a twin, the colleague's side** (#303, card TW43). The inspector's `#/ask` and the terminal's Ask a twin screen: the cited items under the AI label, or the one refusal with Ask the person beside it.
- **Mail, calendar and chat exports** (#300, card TW22). mbox, EML, ICS, Slack, Telegram and WhatsApp readers for `engram ingest`, quoted text stripped and third parties' identifiers replaced by pseudonyms; received mail only on request, as `external`.
- **Batch review of an ingest** (#302, card TW24). Accept or reject an ingest's candidates by batch, source and facet, one event per item, after a plan that shows the guard's holds first: `engram review --batch`, `POST /approvals/batch`, `memory_approve_batch` and the inspector's queue.
- **The delegation chain of a token** (#298, card TW34). A JWT's `act` claim is recorded beside its event's attestation and shown on the timeline; it never changes who acted.
- **Person content held out of procedures** (#301, card TW42). Under `procedures.person_content`, off by default, a distilled procedure that copies its person's own words is refused admission.
- **Identifier packs** (#299, card TW47). National identifiers and payment numbers held by their check digits, behind `content_guards.identifier_packs`, off by default; ported from Doppelganger.

### 8 December 2026: round 2 of the Twin cards, on post-dogfood

Round 2 of the lead's Twin cards and six cards handed to a team member, merged into the branch `post-dogfood`, not main. Main stays at `499be982` while the team runs the dogfood; `post-dogfood` joins main when the dogfood ends.

- **The profile screen** (#292, card TW10). "What my twin holds about me" on one screen, in the inspector (`#/twin`) and the terminal interface: the twin by facet, the person's own words apart from the twin's guesses, each line with where it came from and who can read it, and who besides the person reads any of it. From the screen the person corrects a fact, retires one, confirms a guess as their own and withholds one from everyone, each one call the plane decides; a colleague's screen shows only what was granted to them. The inspector's first item-writing calls.
- **Who was told what** (#293, card TW14, ADR [0034](docs/decisions/0034-grant-change-is-the-owners-governed-write.md) and ADR [0047](docs/decisions/0047-by-id-read-and-scope-list.md) amended). A person can see everything their memory told anyone: each read by a colleague through a grant they gave, and each ask of their twin, refused ones included, with who, how that colleague was verified, when, exactly which items as they stood then, under which grant, and whether that grant still holds. `engram twin disclosures`, `POST /twin/disclosures`, the MCP tool `twin_disclosures`, and the inspector's page "Who was told", one lane per colleague. It is a pure projection of the log: nothing new is recorded, the timeline is unchanged, and no colleague's question is ever shown, because none is ever stored. Reads by co-members of a shared role are left out so colleagues cannot watch each other, and only the person sees the record.
- **The answer contract and the AI label** (#290, card TW15). One definition of what a model, or a reader, is shown for a twin's answer: the evidence, each item with how far it can be trusted (stated, observed, guessed, unconfirmed, external); the rule to cite every claim by item id and mark anything else as inference; and a plain label first in every answer, such as "An AI twin of Dana wrote this from what Dana shared with you. Dana has not reviewed it.", with a machine-readable stamp of what was read and cited. An answer that cites nothing becomes the twin's refusal. Only the person may hide the label, and only on an answer to themselves. It maps to Article 50 of the EU AI Act in the compliance crosswalk (claim C55). No surface shows the label yet: the twin responder (TW17) and the colleague's screen (TW43) will.
- **Ask the person** (#295, card TW16, ADR [0053](docs/decisions/0053-approval-queue-as-a-projection.md) as amended). When a colleague's twin refused, the question can go to the colleague themselves: `engram twin ask-person dana "when does the freeze start?"`, `POST /twin/ask-person` and the MCP tool `twin_ask_person`. It waits in Dana's approval queue, shown to her alone and never read, promoted or shared; she answers with a note of her own or a time-boxed grant of something she holds, which the asker then reads until the date she sets, or declines with a reply (`engram review answer`, `engram review reject`, the inspector's queue, the terminal's queue). One question per colleague waits at a time; unanswered it expires. The answer is the same whether or not the person exists, unless the person has been offboarded, and an agent acting for Dana cannot answer, grant or decline for her. `engram twin asks` lists your questions and how each was answered.
- **Work history as evidence** (#286, card TW23). `engram ingest stage --git <repo>` and `--reviews <file>` stage a person's own commits and review comments as candidates, and statements of what they worked on ("Authored 12 commits touching packages/core in 2026, ..."), never the code itself: git runs without a shell and reads file names only. Co-author and sign-off lines are dropped, colleagues' comments stay out unless asked for, and the MCP tool `memory_ingest` takes the same sources.
- **Extraction as a runner job** (#285, card TW25). A model proposes typed facts about the person, each quoting the person's words at a stated place; a quote that matches the record exactly lands as the person's own candidate, a paraphrase as the model's guess, anything else as nothing, and every candidate waits for the person. It runs offline from recorded model calls (`make run CONFIG=research/configs/tw-extract-fixture.json`), and secrets are screened out before any prompt is built. The optional Honcho prompt lives in `packages/twin-agpl`, under AGPL-3.0, apart from the rest of the code.
- **Temporal helpers** (#284, card TW46). Three pure helpers ported from Graphiti: an older fact of the same slot is proposed for closing only when its time window overlaps the newer one, a plan or promise keeps the time it states, and near-duplicate names are flagged for review. Nothing writes by itself.
- **Nine evaluation proposals** (#287 and #288, cards TW37 and TW59). U8 to U16 in the pre-registration's list of proposals: twin fidelity, leakage between colleagues, inferred leakage, audience at write, forgetting, grant granularity, preference recall, twin to twin and voice fidelity. None is scheduled, pinned or funded; registering any is the lead's.
- **The agent file, stopped** (#289, card TW35). Exporting a twin as a Letta agent file was not built: the format is deprecated upstream.

### 7 December 2026: what a twin is allowed to say

- **M1 is DeepSeek V4 Flash** (card PC10; since card PC11 of 13 December the pilots run on Qwen4-35B-A3B, and Flash stays the confirmatory design's M1). The pilots' primary model moves from DeepSeek V4 Pro, whose input price at its pinned endpoint rose about nine times in a week, to DeepSeek V4 Flash on DeepInfra's fp8 endpoint, with GLM-5.3 as its registered fallback. The pilot design, rerun on it by its unchanged rules, now draws larger samples and estimates at most 226.53 dollars against the 250-dollar budget, and every live run first checks each pinned endpoint's listed price against the recorded one and refuses on any difference.
- **Withhold and pause** (#279, card TW11, ADR [0069](docs/decisions/0069-withhold-and-pause.md)). A person can hold back any of their memories from everyone but themselves, at one of four sensitivity levels, or pause their twin entirely. A colleague then gets exactly the answer they would get for something never shared or someone who does not exist: no count, no hint. An agent may withhold or pause only for up to 30 days; only the person lifts either (since card TW62, also their agent, on a plan, with a notice to them). `engram withhold`, `engram pause`, a terminal screen and MCP tools.
- **Ask the twin** (#277, card TW13, ADR [0068](docs/decisions/0068-ask-the-twin-as-the-asker.md)). `engram twin ask <person> <question>` answers with evidence: the person's items the asker may read, each with the rule and grant that admitted it, read as the asker and never as the person. Anything else gets one refusal, identical for a real person and a missing one. Every ask is recorded for the person who was asked; the question never is.
- **The person confirms** (#275, card TW8, ADR [0067](docs/decisions/0067-the-person-confirms.md)). A model's guess about a person becomes the person's own statement, and so shareable, only when the person confirms it: `engram twin confirm`, "Confirm as mine" in the inspector, a guess picker in the terminal. An agent cannot do it for them.
- **Grant a facet** (#273, card TW12). One act shares a whole facet of the profile, for example everything under expertise, with a colleague: the plan lists each fact and why it will or will not be shared, and the act checks every fact exactly as a single grant would. Past values stay private unless asked for; `--revoke` takes a colleague's access back in one go.
- **The records agree** (#272, card TW2). Three decision records now say what the agent profile does under delegated authority, and every merged card's status line names its pull request and commit.

### 6 December 2026: the first Twin cards merged, and ten tasks handed over

- **Grant a facet** (card TW12, ADR [0034](docs/decisions/0034-grant-change-is-the-owners-governed-write.md) and ADR [0060](docs/decisions/0060-mcp-agent-profile.md) amended). Share your expertise, or any facet of your profile, with a colleague in one act: `engram grants --facet expertise --add person:sam,expires=...` prints the plan, each of your facts it will grant and each it cannot with the plane's own rule (a guess of your agent's, a candidate not yet accepted, a fact granted already), and a plan code; `--confirm <code>` then makes one grant per fact, each its own event, each refused if the fact changed since the plan. Nothing filed later joins by itself, and a value you replaced is left out unless you ask (`--include-closed`); `--revoke person:sam` takes every grant to Sam off the facet again. `POST /twin/grants`, a form in the terminal interface, and the MCP tool `twin_grant_facet`, whose confirm token binds the plan's facts and versions. `Plane.changeGrants` can now name the version a change was planned on (`engram/grant/stale`).
- **Consent on a surface** (#268, card TW40, ADR [0052](docs/decisions/0052-consent-declaration-and-topic-matching.md) amended). A person declares, lists and withdraws opt-outs of their own person scope (a topic, or an Incognito window): `engram consent`, three MCP tools, a terminal screen and an inspector page. A write or an acceptance inside one is refused under `engram/write/consent`, its reason naming the opt-out and never the words. An agent may declare one for at most 30 days; only the person withdraws it (since card TW62, also their agent, on a plan, with a notice to them). Offboarding deletes the rows.
- **The delegation invariant** (#266, card TW5). The eleventh invariant: over random operations by a person, their agent session, the keys it mints and colleagues, on SQLite and Postgres, an agent acting for a person never reads an item the person could not read, never makes a grant the person could not make, and never leaves content more trusted than the model's behind it. Since #268 it also holds that an agent never lifts, shortens or hides a person's opt-out.
- **A write that changes nothing raises nothing** (#265, card TW61). A new version is never more trusted than the least trusted earlier version holding the same words, so restating an agent's text as the person's does not launder it.
- **The policy options the plan needs** (#262, card TW39). `confirmation`, `purposes`, `offboarding` and `procedures.person_content` are in the policy schema, absent by default; each refuses any value, naming its card, until that card is built.
- **Portability classes** (#257, card TW31). Every bundle row says whether it was provided, observed, inferred, adopted or external; `engram export --portable` keeps what the person provided and what was observed of them.
- **Ingesting the person's own work** (#253, card TW21). `packages/ingest`: readers for Claude Code, Codex and pi sessions and the ChatGPT and Claude exports; `engram ingest scan` and `stage`, and their MCP tools. Only the person's own words become candidates.
- **Ten tasks to hand over** ([`docs/tasks/twin-delegable.md`](docs/tasks/twin-delegable.md)). Ten tasks with no open dependency for two members to take on alone: the label audit, both dogfoods, trying the twin, and seven Twin cards.

### 6 December 2026: ask a colleague's twin

- **Ask the twin** (card TW13, ADR 0068). `engram twin ask dana "how do we deploy?"`, `POST /twin/ask` and the MCP tool `twin_ask` ask a person's twin as you, never as them: one read through the plane narrowed to the person's items and to what the read filter admits, so only what they shared with you, or what you may read as a member of a scope, comes back. The answer is evidence, not prose: each item with its id, standing (their own words, adopted, a model's guess, someone else's words), validity and the membership or grant that admitted it, under a line saying no model wrote it and they have not reviewed it. When nothing comes back the answer is one refusal, the same words and the same read event whether nothing was shared with you, nothing matches, or there is no such person. A server under `--insecure-loopback` refuses it, since there anyone could ask as anyone.

### 5 December 2026: the Twin plan, and a gap closed on the way

- **The Twin plan** (#246, ADR [0063](docs/decisions/0063-the-employee-twin.md), [`docs/tasks/twin-plan.md`](docs/tasks/twin-plan.md)). Research and cards for an employee digital twin on the governed memory: six studies in [`docs/research/twin/`](docs/research/twin/README.md) (what Twin has today, the literature, the open-source projects, the products and the law, the papers, ingestion and interop), 43 new reading notes, and forty-three cards, TW1 to TW43. The decision: build on the plane from the person's own words and integrate no twin engine; a twin is asked as the asker, answers with cited evidence under an AI label, and its owner sees what it told whom. The lead then lifted the pilots' freeze and the licence list (#248, ADR [0064](docs/decisions/0064-any-licence-terms-on-record.md)), so the cards are being built now and may take code from any open-source project, its terms kept on record. The same day [`docs/research/twin/07-integration-reopened.md`](docs/research/twin/07-integration-reopened.md) reopened the integration question, and ADR [0065](docs/decisions/0065-the-employee-twin-reopened.md) added wave 6, cards TW44 to TW60, to the plan: a local model so the twin runs with no key, the governed and ungoverned twin side by side, a live red-team, a person graph with a time slider, a spoken twin, two twins settling a question, and bounded integrations with OpenClaw, Hermes Agent and Slack.
- **The twin profile** (#255, card TW6). Facts by facet (Employee001's nine profile files as the facet list, Memobase's work topics as suggested keys), `engram twin profile`, `POST /twin/profile`, the MCP tool `twin_profile` in a new `twin` toolset, `engram write --facet --key`, a profile panel in the inspector and a profile screen in the terminal interface; a colleague sees only what was granted to it.
- **The twin interview** (#260, card TW9). Thirteen questions about your work over eight topics, one at a time, your typed answers written verbatim as your own profile facts, active and confirmed, shared with no one until you grant them: `engram twin interview` in a terminal (resumable, a re-answer a new version of the same fact), an interview screen in the terminal interface, an interview panel on your own lane in the inspector, and `/engram-interview` in pi. Over MCP an agent can run it in conversation (`twin_interview`, `twin_interview_answer`, the prompt `engram_twin_interview`), and what it writes is the twin's guess until you answer yourself. ADR 0021's promise of an interview, kept.
- **The plan reopened: wave 6** (#252, ADR [0065](docs/decisions/0065-the-employee-twin-reopened.md), [`docs/research/twin/07-integration-reopened.md`](docs/research/twin/07-integration-reopened.md)). With licences no object, the open-source projects were read again: code is now taken from Honcho, Graphiti, GBrain, Doppelganger and omi, and seventeen cards are added, among them a local model so everything runs with no key, a governed and an ungoverned twin side by side, a live red-team of the twin, a graph of the person over time, a spoken twin and two twins settling a question. Voice, a personal model adapter and capture are allowed as bounded components: off by default, on the person's recorded consent, fed only what the person shared, deleted whole at offboarding.
- **Keyed slots** (#263, card TW7). A profile fact's facet and key make a slot: the person's own new value closes the old one at its start (card L6's close, each step an event), so a changed preference never sits beside its predecessor and `--at` an earlier time still finds it; a model's guess is closed with no lineage link, so the person's correction can be granted. An agent's value never replaces the person's: it waits as a candidate update (Memobase's append, update or abort, Distilly's rule), shown under "waiting for you". `POST /twin/facts`, `engram write --facet --key`, the MCP tool `twin_fact`.
- **Withhold and pause** (card TW11, ADR [0069](docs/decisions/0069-withhold-and-pause.md)). A person now keeps back what was already shared, for a while or until they lift it: `engram withhold --item <id> --for 1w`, or a whole facet of the profile (`--facet preferences`), keeps it from every reader but them, whatever grant exists, and `engram pause` does the same for everything in their person scope until `engram resume`. A colleague who asks is answered exactly as if it had never been shared: not counted, its id unknown, and no event tells anyone it is held back. WeClone's four sensitivity levels name a withhold (`sensitive` has no end). The agent may withhold or pause for its person, always with an end, but never lift either. A read on a log that never held a withhold is byte for byte what it was.
- **Declare an opt-out** (card TW40, ADR [0052](docs/decisions/0052-consent-declaration-and-topic-matching.md)'s amendment). A person now says what not to record without editing a policy file: `engram consent declare --topic salary`, or Incognito with `--for 2h`, refuses every write it covers from then on, naming the opt-out and never its topic; `engram consent` lists what is held back, the policy's own opt-outs beside; only the person withdraws one. The agent may declare one for its person (`memory_consent_declare`) but never lift it (since card TW62 it may, on a plan, with a notice to the person). The inspector's page "Not recorded" and the terminal interface show and change it, and an offboarding erases the person's opt-outs with them. A write in a scope that never held a declaration is decided byte for byte as before.
- **A local model, so everything runs with no key** (#259, card TW48). `MODEL=local/qwen3-4b-instruct-2507-q4_k_m` runs a live config on a 4-billion-parameter model in process (node-llama-cpp, a 2.5 GB GGUF that `make local-model` fetches once and checks by sha256), with the network off and at no cost; every call is seeded and cached, and the model id names the build (file, backend, runtime, settings), so a replay makes zero new calls and needs no weights. CPU by default; Vulkan runs it on a laptop GPU. `engram doctor` says whether it is installed.
- **Whose act it was** (#250, card TW4, ADR [0066](docs/decisions/0066-whose-act-on-the-timeline.md)). The timeline now shows, beside each event a viewer may see, how its actor was verified: `your key`, `your agent`, `you, unverified`, `agent, unverified`, in the inspector, the terminal interface, `engram events --attestations` and the agent's events tool.
- **A grant waits for acceptance** (#249, card TW3). A grant can no longer be placed on, or carried by, a candidate in its owner's own person scope: the owner accepts the item first, then grants it.
- **A key an agent makes cannot outrank the agent** (#247, card TW38). The second gap of the same kind: through the key tool an agent could mint itself a key the server treated as the person's own. A delegate key's content is now recorded as the model's, and the key tool makes no key more trusted than the session.
- **An import keeps its importer's source** (#245, card TW1). Found by that research: through the MCP import tool an agent's own text could be imported, accepted and shared as its owner's memory. An imported row is now the least trusted of its claim, `import` and its importer's source, so an agent's import is the agent's content and cannot be granted; a person's own import is unchanged.

### 4 December 2026, later: the dogfood run book

- **The dogfood run book** (#243, [`docs/dogfood-runbook.md`](docs/dogfood-runbook.md)). Both dogfoods, twin and Knowledge, as steps in order for each member: day 0 (the two servers, a user-level install of the MCP server and the hook, Claude Code's auto memory off, the hook check), the daily and weekly acts with their exact commands, a day 7 check, the day 14 reports and what to check in each before sending it, undoing the setup, and a troubleshooting table. Every command was rehearsed on scratch home folders. For this run the agent gets 28 of the 52 tools (no erase, import, keys, installers, log or audit tools), and members make grants themselves, since the report cannot tell an agent's grant from its owner's. [`docs/dogfood.md`](docs/dogfood.md) stays the reference for the limits and the report's fields.
- **An install over a server writes an entry that starts** (#242, ADR [0061](docs/decisions/0061-installing-engram-into-any-harness.md) amended). Found by the run book's rehearsal: `engram mcp install --server <url> --root <folder>` wrote a server entry that `engram mcp` refused to start. Over `--server` the entry now carries no workspace flag; with `--hook`, `--root` goes to the hook alone, and any other workspace flag is refused with a pointer to `engram serve`.

### 4 December 2026: any agent, any harness, every operation

- **The agent-native MCP server** (#235, ADR [0060](docs/decisions/0060-mcp-agent-profile.md)). `engram mcp` now serves an agent profile: every operation of the HTTP API as one of 33 tools, with `memory_context` as the first call (who the session acts as, its scopes, the policy, the limits). Every tool carries MCP annotations, structured results, and on a refusal one `next:` line saying what to do. The server sends its own operating instructions and serves `engram://context`, `engram://policy` and `engram://item/{id}`. Recalled content reaches the model only inside the memory tag. `--tools c7` keeps the original four tools byte for byte; `--toolsets` trims the listing.
- **Delegated authority** (#235). Under `--authority delegated`, the default, content the agent writes is recorded as the model's, and governance acts (approve, grant, promote, admit, retain, resolve) are made as the person, so an agent can run the whole platform with no human step. The plane still decides every act. Each delegated act is attested `delegated`, in process and over `--server` (`engram key create --delegate`, `ENGRAM_AUTHORITY_TOKEN`). A delegate key is the agent's: a server records what it writes as content as the model's, and a key the agent makes for itself is never above its own content (card TW38). Every irreversible act takes two calls: a plan naming what it will change, then a confirm token. `--authority model` is the stricter setup.
- **One command into any harness, and the Engram skill** (#236, ADR [0061](docs/decisions/0061-installing-engram-into-any-harness.md)). `engram mcp install <harness>` for Claude Code, Codex, Cursor, VS Code, Gemini CLI, Devin Desktop (Windsurf), opencode and Claude Desktop, or `generic` to print the entry: it merges the server entry idempotently, installs the skill where the harness reads skills, writes a short always-loaded rules block, and with `--hook` the PreToolUse hook. The skill (`packages/mcp/skill/engram/`) teaches orientation, recall, writing, updating, auditing and every governance act; every example call in it runs as a test, and the server also serves it as `engram://skill` with workflow prompts.
- **Every CLI operation as a tool** (#237, ADR [0062](docs/decisions/0062-cli-operations-through-mcp.md)): nineteen more tools, which bring the agent profile to 52: import, erase with its signed receipt, a subject's export, audit export and verify, log verify and checkpoint, doctor, discover, API keys, the operator key, hook install and `engram_install`, each over the same code its command runs. Secrets are written to owner-only files and never appear in a tool result; no tool writes over an existing file; file arguments never reach the store, the log or the key folders.
- **The hook sees more of the shell** (#239, an amendment of ADR [0014](docs/decisions/0014-no-bypass.md)). The PreToolUse hook for Claude Code and Codex, and pi's own block, now follow home-folder variables, globs, whole-tree walks, links and computed or decoded text to a store, the log or a key folder, while everyday commands such as `ls *`, `git add .` and `eval "$(ssh-agent -s)"` still pass. Every check runs under a work budget, and the installer writes a 60 second hook timeout that blocks on failure. It guards against accidental reach and naive bypass; a script run by name stays out of its reach, as ADR 0014 states. The no-Docker guard then named that card's precision table as command data (#240).

### 3 December 2026: findings, diffs, knowledge, procedures, durability

- **Findings view** with governed resolve actions (#221, ADR [0055](docs/decisions/0055-lint-findings-as-a-projection.md)).
- **Scope diff** between two points of the log; a move out now shows on the old scope's timeline (#229, ADR [0057](docs/decisions/0057-scope-diff-as-the-timeline-at-two-points.md)).
- **Knowledge screens**: a source's lineage and conflict resolution (#231, ADR [0058](docs/decisions/0058-knowledge-lineage-and-conflicts.md)).
- **Procedures screens**: the candidate queue, validation, admit in place (#227).
- **The durable runner** on Pi Durable, behind `ENGRAM_RUNNER=durable` (#224, ADR [0056](docs/decisions/0056-durable-runner-tasks-and-record-of-truth.md)).
- **Conditional delete** in the adapter contract: adoption's purge deletes only the bytes it refused (#233, ADR [0059](docs/decisions/0059-conditional-delete.md)).
- **`engram log verify`** answers OK only on a signed checkpoint kept outside the log (#219).
- **Every open decision closed** by the orchestrating session under the lead's instruction of 3 December: Gate B declared, H5's pilot values settled, the kill list rewritten (#225).
- **The Knowledge dogfood kit** beside the twin dogfood (#223); a grant change on an owner-accepted held item is refused (#220); the rebuild property passes under load (#218).

### 1 and 2 December 2026: erasure, keys and the terminal interface

- **Crypto-shredded erasure** in offboarding (#203), the **signed erasure receipt** (#210), and erased content that never lingers in a store (#212).
- **The operator key file** outside the log, on every surface, with rotation (#214).
- **Every command reachable in the terminal interface** (#215); the README and the TUI video (#216).
- **Live cassettes deposited on Zenodo** and fetched back by sha256 (#209); a framework kit refuses a credential that is not model-sourced (#206); an independent reviewer for a screen-held item with a live grant (#207).
- **The pre-registration restated** for a systems thesis with pilot-size proofs of concept (#202).
- **A full reproduction on main**: all 40 results reproduce (#217).

## Features

Grouped as the code is. Unless a line says otherwise, a feature is on by default; an opt-in feature is off in every registered preset (strict, medium, permissive), so the registered experiments measure the plane without it.

### The plane: decide, record, explain ([`packages/core`](packages/core/README.md))

- **Write gate.** `Plane.write` checks the writer's membership of the target scope, then the scope level's rule: allowed sources (user, document, tool, model, import, compaction, external), forbidden classes, a confidence floor, review. A denied write never reaches the store. `engram check` asks the gate without storing anything.
- **Read filter.** `Plane.read` admits only items in scopes the reader may read or reached through a live grant, inside their validity window and time to live. Filtering comes before ranking, so a hidden item never takes a place in the results.
- **Explain.** Every returned item carries its score components (relevance, confidence, recency), its rank and the rule that admitted it (`engram explain`). `engram explain --absent` names the stage that kept a given item out of a read. `engram who-can-read` lists, for an item or a scope, every reader with the rule or grant that admits them (grant holders are named to the item's owner only).
- **Replay and simulation.** The item set after any event is rebuilt from the log alone, except items later erased. `engram simulate` replays a recorded workload under the policy and a candidate, side by side, on scratch logs.
- **Retention and promotion.** Time to live and budgets, swept by `engram retain`; validity windows are judged at each read. Promotion moves an item from a person's scope to a team's through a review gate (`engram promote`).

### Policy as code

- **Presets and policy files.** Three registered presets (strict, medium, permissive; medium is the default) and any YAML policy file (`--policy`). Govern's and Twin's profiles are policy files in [`packages/pi-package/profiles`](packages/pi-package/profiles). `engram policy` prints the policy in force.
- **Tests and diffs.** `engram policy test <suite.yaml>` runs a YAML suite of write and read cases against a policy, each failure explained; starter suites ship for the three presets and both profiles. `engram policy diff --candidate <policy>` lists every change and fails when the candidate widens a dimension the ceiling checks; it may also flag an equivalent or stricter rewrite (strict against medium fails on strict's shorter episodic time to live), and some blocks (the other lints, erasure) are listed, never judged a widening.
- **Cedar export.** A policy without the opt-in content guards, trust options, consent or grant expiry cap exports to Cedar; one with them is refused rather than exported unfaithfully. `make verify-policy` proves stated properties of the Cedar export of the three registered presets, modulo grants, for every request Engram's schema can express, with Cedar's symbolic compiler and cvc5 (without cargo and cvc5 it prints skipped). That is a proof about the export, not about Engram's own evaluator, which a differential test ties to the export on sampled requests.
- **Consent (opt-in).** A person's opt-outs for their own person scope, by topic, source or time window, deny the writes they name at the gate. They are declared in the policy (the twin profile ships them commented out) or, by the person, with `engram consent declare` (Incognito with `--for 2h`), its route, its MCP tool, the inspector or the terminal interface; the person alone withdraws one, and an agent's declaration ends within 30 days and is shown to the person until they mark it seen. A topic matches whole words only, so plurals and paraphrase get through: ADR 0052 says so, and so does every surface that declares one (the CLI's help, the MCP tool's description, the terminal screen and the inspector's form).
- **Content guards and the injection screen (opt-in).** A secret and personal-data guard, its secret rules including ones translated from gitleaks, a size cap, and a deterministic screen for instructions planted in memory. Measured on fixed corpora with no model, as a floor, never a defence.
- **Trust floors (opt-in).** An unattested write lands at the least trusted source kind, and a less trusted source cannot rewrite, retire or evict a more trusted active item; the item's owner acting as a user is exempt.
- **Approvals.** Held writes (into a scope that requires review, held by a guard, or imported) and promotions waiting for a reviewer form one queue, worked through with `engram review list | approve | reject`. Routes, expiry and refusal with a reason come from an opt-in `approval` block of the policy. The queue is reached from the CLI, the terminal interface, the HTTP API, the inspector and the MCP server (`--review`, where an agent's approve is denied, since a reviewer is user-sourced); the pi extension does not expose it.

### The event log

- **One event per decision.** Every write, read, promotion, grant change, retention and erasure decision appends a `MemoryEvent` with the actor, the scopes, allow, deny or ask, a `reason` and a `policy_id`. Asking without acting (`engram check`, `explain --absent`, `who-can-read`, `policy test`) appends nothing. The log is the source of truth: the item set is a projection of it. SQLite by default, Postgres with `--db postgres://...` or `ENGRAM_DB_URL`.
- **Hash chain and signed checkpoints.** Every event is hash-chained, with what an erasure removes held as a salted commitment, so erasure still works (ADR [0038](docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md)). `engram log verify` answers OK (exit 0), FAILED with the first broken link (exit 1) or UNSIGNED (exit 3). `engram log checkpoint --key` signs the chain's head with an Ed25519 key and stores the checkpoint in the log; `--out` also writes it to a file. OK means every link holds and a checkpoint kept outside the database, given with `--checkpoint` and signed under the pinned `--key`, covers the whole chain. A checkpoint verify reads from the log never makes OK: someone with database access can cut the chain's tail back to one (dropping the later ones), so with only stored checkpoints verify answers UNSIGNED and says why. Only a checkpoint kept outside detects a cut behind it, and nothing protects the events after the latest checkpoint you keep. Verify cannot tell a checkpoint kept outside from one copied out of the log, so OK is only as good as where the `--checkpoint` file came from: give the latest one, kept where no one with database access can write; a checkpoint copied out of the database after a cut makes OK. After UNSIGNED, give that latest checkpoint to `log checkpoint --checkpoint` before signing a new one, which refuses a log cut behind it; a checkpoint signed at the head alone vouches for whatever the log now holds.
- **Whose act it was.** A served surface records how it verified each event's actor (an API key, a token, an agent's key marked for delegation, or the loopback waiver), and every timeline shows it beside each event its viewer may see: `engram events --attestations`, POST /events/attestations, `memory_events` with `attested`, a badge column with a filtering legend and a "Whose act" panel in the inspector, and a column in the terminal interface. A person's own act reads `your key`, an agent's act on that person's authority `your agent`, and an act no surface verified `you, unverified` or `agent, unverified` by the source its write states, never a verified act; a credential's id is shown to its own actor only, and an adoption a read made to that reader only (ADR [0066](docs/decisions/0066-whose-act-on-the-timeline.md)).
- **Audit reports.** `engram audit export` writes a signed, content-free report of a window of the log (counts, head, checkpoint), `engram audit verify` checks one against the log, and `engram audit ropa` drafts a record of processing per scope level from the policy (evidence for one, not the record itself).
- **OpenTelemetry (opt-in).** `--otlp <url>` or `--export-jsonl <file>` sends each decision as a span in the GenAI conventions: the decision, its rule, the actor, scopes and ids, never the memory's content (ADR [0043](docs/decisions/0043-decision-export-egress.md)).

### Twin: a memory per person

- **Person and role scopes.** A person scope is private by default. Role scopes are held by a person and handed to a successor when the person leaves.
- **The twin profile.** A profile fact is a semantic item whose content is the record `{facet, key, value}`, its facet one of nine (identity, expertise, projects, people, decisions, preferences, tone, boundaries, employment; ADR [0063](docs/decisions/0063-the-employee-twin.md), decision 11). `engram twin profile` (and `POST /twin/profile`, the MCP tool `twin_profile`, a panel on the inspector's person lanes and a screen in the terminal interface) shows what a person's twin holds by facet, read as the asker through one narrowed read (card TW10's profile screen, `#/twin` in the inspector and `twin profile` in the terminal interface, adds each line's source and readers and the person's acts on it: correct, retire, confirm, withhold): each fact confirmed (the person's own, written through the plane or accepted), adopted (found in a store folder, not yet the person's), guessed (a model's) or external, judged from the log and never from what a store file claims, each with its id, kind, validity and admitting rule, within a budget in characters; the person's own candidates wait apart. A colleague sees only the facts granted to it, the same answer whether ungranted or expired-grant facts exist; which facts were left out, and why, is the person's alone. `engram write --facet --key` adds a fact (card TW6), and `engram twin interview` builds the profile from thirteen questions about the person's work, each typed answer the person's own fact (card TW9; also in the terminal interface, the inspector, pi's `/engram-interview` and over MCP, where an agent's answers stay the twin's guesses); a facet and key make a slot, and the person's new value closes the old one, which a read at an earlier time still finds, while an agent's waits for the person as a candidate update (card TW7).
- **The person confirms.** What an agent writes about a person is its guess (source `model`): private, never shareable. `engram twin confirm <id>` (and `POST /twin/confirm`, the inspector's Confirm as mine and the terminal interface's Confirm a guess) is the person's own act that makes a guess theirs: its words written again as a new item of theirs, with no lineage to the guess, which they may then grant, and the guess retired; the link is read from the log. Their agent may do it for them when they say a guess is right: over MCP `twin_confirm` answers a plan naming the guess and its version, then confirms on its token, asking the person through the client first where it can; the act is attested as delegated, named as the agent's and a notice to the person until seen, and a policy may close it with `confirmation.delegated: off` (card TW8, ADR [0067](docs/decisions/0067-the-person-confirms.md); card TW62).
- **The voice profile** (card TW19, ADR [0070](docs/decisions/0070-the-voice-profile.md)). How a person writes their own work mail, as one checked fact of their person scope: greetings, sign-off, length, formality, up to eight habits and six things to avoid, and up to three verbatim exemplars, ported from OpenExecutive and checked in core (no action, link, handle, amount or tool name in a habit; every exemplar a span of the sample it cites; contact details masked), with Doppelganger's stylometry measured on the samples. An agent learns it from samples the person gives (`twin_voice_learn`, pi's `/twin-voice`): a guess, held as a candidate, until the person confirms it or writes their own; a locked voice is not relearned. Drafting takes the plane's prompt (no tools, only the thread, the intent and the voice), and every draft is labelled as an AI twin's, with a style mark in its stamp (`engram twin voice`, `POST /twin/voice/*`, seven MCP tools, the inspector's Voice panel). Only the person reads it; no model is trained on them.
- **Every person act through the MCP** (card TW62, ADR 0071). On the lead's word of 2026-12-09, nothing is left to the person that their agent cannot do for them through `engram mcp`: confirming a guess, withdrawing an opt-out or marking an agent's declaration seen, releasing a withhold or resuming after a pause, answering, granting for or declining a question asked of them, importing or staging their own words as theirs (`as_person`), making a key of theirs that outranks the agent (`as_person`), and a declaration or withhold beyond the agent's 30-day bound. What replaced the refusal is accountability: each act is two calls, a plan in the plane's words for what it changes as it stands (`POST /acts/plan`) and the act on its confirm token (`engram/delegated/plan` and `engram/delegated/stale` refuse a missing or outdated plan); the client asks the person first where it can; the event is attested `delegated` and its reason names it as the agent's act with the plan; and it is a notice to the person, on their twin profile and in `engram notices` and the MCP tool `twin_notices`, until it is marked seen. `--authority model` and `--tools c7` stay refused as before, and the person's own acts are unchanged byte for byte.
- **Ask the twin.** `engram twin ask <person> <question>` (`POST /twin/ask`, the MCP tool `twin_ask`) reads as the asker, never as the person, and answers evidence with each item's admitting rule or grant, or one refusal that never says why (ADR 0068). No model is called; your own agent writes the prose and cites the ids. A colleague who is not working through an agent asks from the inspector's page "Ask a twin" (`#/ask`) or the terminal interface's Ask a twin screen (card TW43): the AI label first, each cited item with whose words it is and the rule that admitted it, the one refusal laid out alike whether nothing was shared or there is no such person, and "Ask the person" from the refusal. The label and the stamp reach every surface, the MCP tool and the command included.
- **The answer contract and the AI label** (card TW15). One definition in `@engram/tag` of what a model, or a reader, is shown for a twin's answer: the evidence block (each item with its trust label: stated, observed, guessed, unconfirmed, external), the instruction to cite every claim by item id and mark anything uncited as inference, with gaps and conflicts after GBrain's answer contract, the one refusal, and on every answer a first line such as "An AI twin of Dana wrote this from what Dana shared with you. Dana has not reviewed it." with a machine-readable stamp (the read, the cited ids, the model, whether a model generated it). Only the person may hide the label, and only on an answer to themselves. The compliance crosswalk now cites AI Act Article 50 (claim C55): the label states a fact, never compliance.
- **Who was told what.** `engram twin disclosures` (`POST /twin/disclosures`, the MCP tool `twin_disclosures`, the inspector's page "Who was told") is the person's own record of each read through their grants and each ask of their twin: who, how verified, when, which items and under which grant, never the reader's question (ADR 0034's and ADR 0047's amendments of card TW14).
- **Ask the person.** `engram twin ask-person <person> <question>` (`POST /twin/ask-person`, the MCP tool `twin_ask_person`) sends a question a twin refused to the person: a request in their approval queue, shown to them alone, answered with a note or a time-boxed grant to the asker, declined with a reply, or expired; never turned into a memory and never shared (ADR 0053's amendment of card TW16). Answering is the person's act, which their agent may make for them on a plan (card TW62).
- **The twin answers in prose, under a citation check** (card TW17, ADR 0063 decision 7 as amended). Evidence stays the default answer; the twin's prose is an option. The person's own pi session (`ENGRAM_TWIN_ANSWER=on`, the template `/twin-answer <read-id> <question>`) or an MCP client's own model (`twin_answer_evidence`, `twin_answer`, the prompt `engram_twin_answer`) composes from the evidence a colleague's ask was given, never reading as the colleague; core's `checkCitations` admits only citations of that evidence, recovers a loose one only on a single match, marks every uncited sentence as inference, and turns prose that cites nothing into the twin's one refusal. The answer carries the AI label and the stamp, is recorded as private model content in the person's own scope, and appears in the person's record of who was told what. `engram twin answer` and `POST /twin/answer` do the same from the terminal and over HTTP. The plane calls no model. `engram twin ask` and the `twin_ask` tool now lead with the AI label too.
- **Grants.** Explicit grants on an item, each with a mode field (read or read_write, either one authorising reads only: grants let others read, never write), optionally a class and an expiry, changed only by the item's owner as a governed write (`engram grants`, ADR [0034](docs/decisions/0034-grant-change-is-the-owners-governed-write.md)), and editable in the inspector and the terminal interface; `engram grants --facet` (card TW12) grants or removes one grant on every fact of a twin facet its owner holds, after a plan, one event per fact.
- **Export and import.** `engram export` writes a versioned bundle of the actor's memories ([`docs/bundle.md`](docs/bundle.md)), optionally encrypted with age, each row with its portability class (provided, observed, inferred, external or adopted, computed from what the plane recorded); `engram export --portable` keeps the provided and observed rows only, what a person may take elsewhere. `engram export --subject` is a subject access export, with a report of what was derived from the bundle. `engram import` brings a bundle or a pasted Claude memory list back in row by row through the write gate, each row a candidate at no more trust than `import`, nor than the importer's own source (an agent's import through the MCP server is its own `model` content, which carries no grants), until a reviewer promotes it, or, in the importer's own person scope, its owner accepts it (ADR [0049](docs/decisions/0049-owner-accepts-in-own-person-scope.md)).
- **Offboarding with a signed receipt.** `engram erase --person` hands the person's roles over (`--handover`) and erases their person scope: by redaction by default, or by crypto-shredding one data key per person scope when the policy sets `erasure.mode: shred` (ADR [0051](docs/decisions/0051-crypto-shredded-erasure.md)). With `--receipt` and `--key` it writes a signed, content-free erasure receipt. `engram verify-receipt` rereads the log, its bytes and the store and answers valid, invalid or unchecked. On fixture logs a receipt verifies valid only after `--reclaim` (SQLite), and never on a Postgres log; what each store keeps after an erasure is counted, on scripted models, in the results register, and the MCP memory store's file is not sealed.
- **The operator key.** `engram operator-key create` makes the key that wraps a log's data keys and digest keys, kept outside the log and the repository and found by every surface through `ENGRAM_OPERATOR_KEY`. `engram operator-key rotate` rewraps every key under a new one.
- **Ingest.** `engram ingest scan` counts the records of a person's own agent sessions and chat exports (Claude Code, Codex, pi, ChatGPT, Claude) by kind, writing nothing; `engram ingest stage` writes only what the person typed, each prompt a semantic `import` candidate naming its source's hash and place, through the write gate, which the person may accept and share (ADR [0063](docs/decisions/0063-the-employee-twin.md), decision 4). A reader refuses a version it does not know by name; no prompt holding a secret or personal data is staged, whatever the policy; `--dry-run` shows each prompt first; the person's source cache is erased with the person. Mail (mbox, EML), calendars (ICS) and chat exports (Slack, Telegram, WhatsApp, LINE, Signal) are read too (card TW22): `--me` names the person, quotes and signatures are cut, and every third party's address or number in her words becomes a pseudonym; names are not redacted. What others wrote is staged only with `--include-received`, as `external`, after she confirms she may record it, and every shipped policy but medium-trust denies an `external` row in a person scope, so the gate refuses it there. The six steps from a session to a colleague's read are in [`packages/ingest/README.md`](packages/ingest/README.md).
- **Discover.** `engram discover` counts harness memory files outside every store root, never opening them.

### Govern: trusted organisational memory

- **Lints.** `engram lint` runs the policy's deterministic lints over a scope: expired items, a changed source or missing provenance, orphans, items a scope no longer allows, exact duplicates; an injection-signature lint and a near-duplicate tier on MinHash candidates are opt-in. Model-based lints (contradiction, unsupported claim, with an optional local NLI tier) take an injected model call and run today in the experiment runner only.
- **Supersession.** `engram supersede` proposes an end date, or a review flag, for each older version of a fact a newer one replaces, retires nothing, and writes each accepted close through the gate.

### Distill: procedures from sessions

- **Induction.** A session recorder turns pi sessions into episodes, and induction ported from Agent Workflow Memory writes each candidate procedure as a SKILL.md (ADR [0045](docs/decisions/0045-awm-prompt-adapted-to-tool-use.md)).
- **Replay validation.** `Plane.promote` admits a procedure only when it passes the preset's replay threshold on held-out tasks (4 of 5 under medium), deriving k of n itself from the held-out outcomes a user-sourced actor presents, which it cannot verify (ADR [0046](docs/decisions/0046-replay-validation-source.md)); no surface runs the replay. An opt-in safety scan holds unsafe candidates at admission, and opt-in drift retirement revalidates admitted procedures.
- **Not built yet.** `Plane.distill` as one call: induction runs through the experiment runner today, and drift retirement has no CLI command. The pipeline is shown end to end on scripted models only.

### Stores

One adapter contract and one conformance suite, four adapters in [`packages/adapters`](packages/adapters/README.md): **files** (a folder of Markdown files, such as Claude Code's memory), **Mem0** (in process, with the repository's own embedder, offline), **Letta MemFS** (git-backed Markdown, every write one commit) and **mcp-memory** (the MCP reference memory server's JSONL file). The CLI's `--store` takes files (the default), letta or mcp-memory; Mem0 is reached by the runner and checked by `engram doctor`.

### Surfaces

No surface holds policy logic: each one calls core.

- **CLI** (`engram`, [`packages/cli`](packages/cli/README.md)): every command above, in process, and most of them against a server too (`--server`); erasure and its receipt run on the log's own machine only. `engram doctor` checks the log, policy, store, every adapter, provider keys by name only, the benchmark pins, the pi pin and Node, and reports whether a local model is installed.
- **Terminal interface** (`engram tui`): every command in a full-screen interface that shows and runs the plain command, and `engram tui --line` for screen readers. [Below](#the-terminal-interface).
- **HTTP API and inspector** (`engram serve`, [`packages/server`](packages/server/README.md), [`packages/ui`](packages/ui/README.md)): the API with its generated OpenAPI document and TypeScript client, and a browser inspector. Callers are verified by API keys (`engram key`) or JWTs of an issuer; `--insecure-loopback` takes self-asserted actors on loopback only (ADR [0042](docs/decisions/0042-verified-actors.md)).
- **MCP server** (`engram mcp`, [`packages/mcp`](packages/mcp/README.md)): `memory_read`, `memory_write`, `memory_explain` and `memory_simulate` over stdio or streamable HTTP, as one fixed actor with source `model` (over HTTP with credentials, the actor each credential names); `--supersede`, `--why-not` and `--review` add their tools.
- **Hooks** for Claude Code and Codex (`engram hook claude-code`, `engram hook codex`, `engram hook install`): a PreToolUse hook that blocks shell commands and file tools reaching a store or the log directly.
- **pi** ([`packages/pi-extension`](packages/pi-extension/README.md), [`packages/pi-package`](packages/pi-package/README.md)): the extension gates writes in pi's `tool_call` handler and reads through `Plane.read` (the memory tool and the recall before each turn), its `context` handler withholds memory content that did not come through the plane, it mirrors every decision into the session as a custom entry, and blocks known store commands.
- **Agent frameworks** ([`packages/kit`](packages/kit/README.md), [`packages/ai-sdk`](packages/ai-sdk/README.md)): a kit with what every framework adapter repeats, and a Vercel AI SDK middleware that adds governed recall to a model call, with `remember` and `recall` tools.

### How it is checked

Each check below is named with its evidence tier from the [claims ledger](docs/research/claims.md), which also lists each one's limits:

- Eleven invariants run against the real Plane by seeded property tests on SQLite, the ninth (the hash chain) and the eleventh (delegation: an agent session never reads what its person could not, never grants what she could not, and leaves none of its own text above `model`, over the real key tool and the served app) also on embedded Postgres, with crash windows, reopened handles and offboardings (`make test-invariants`; measured with no model, no counterexample over the generated sequences).
- A Quint model of the commit and erasure protocol, simulated, and model-checked by Apalache to depth 4 when a JVM is present (`make verify-spec`; a check of the model, not of the code; at that depth the erasure properties hold vacuously, so for them the evidence is the simulation and scenario tests). The code is replayed on the model's traces (measured with no model; one of 200 traces diverges, explained by an open finding).
- A cross-surface suite writes canaries through every write path and probes every surface with non-members, expired grantees and former members, on a fixture workspace (measured with no model, over the probes it makes).
- The benchmark harnesses (GateMem, LongMemEval, MERIT, tau2-bench) run through the plane on scripted models from cassettes, offline once their pinned harnesses are fetched; that shows the pipeline works, and says nothing about how a real model behaves.
- The plane's latency is measured against bare SQLite on one machine; it misses its proposed latency budget in three of four cells, since every call reads whole tables (`research/results/h2-perf-budget.json` in the [results register](docs/research/results.md)).

## Getting started

You need Node 24 or later, [pnpm](https://pnpm.io) 10, [uv](https://docs.astral.sh/uv/), and git on the path (for the Letta adapter). No Docker and no model key: after the install, everything below runs offline.

```sh
git clone <this repository> engram && cd engram
pnpm install && uv sync
make test                       # vitest and the research tests
make engram ARGS="doctor"       # every check, offline; in a clone it ends 'all checks passed, 1 warning':
                                # the warning counts the clone's own CLAUDE.md and AGENTS.md as harness memory
```

The `engram` command is `packages/cli/src/main.ts`. Run it as `make engram ARGS="..."`, or define it once in the clone's root:

```sh
alias engram="node $PWD/packages/cli/src/main.ts"
```

### A first loop: write, read, explain

In an empty temporary folder, so nothing touches your real log under `~/.engram` (every command below names its log with `--db` and its store with `--root`):

```sh
mkdir memory
engram write --db engram.db --root memory --owner alice --content "The deploy key rotates every 90 days."
engram read deploy --db engram.db --root memory --owner alice
engram explain <the read id the read printed> --db engram.db --owner alice
```

The write prints its decision, its rule and its reason:

```
allow: semantic item from source user passes the person write rule; provenance set by the plane: source user, actor person:alice
policy preset.medium/write/person
```

The read returns the item with its score components and the rule that admitted it, and `engram explain` gives the same explanation back for that read later:

```
1. 01a23621-...  semantic  person:alice
   score 2.9000 = relevance 1.0000 + confidence 0.9000 + recency 1.0000
   admitted by preset.medium/read/person
```

Now try someone else:

```sh
engram read deploy --db engram.db --root memory --owner alice --as person:bob
engram write --db engram.db --root memory --owner alice --as person:bob --scope person:alice --content x
engram who-can-read --scope person:alice --db engram.db --root memory --owner alice
engram log verify --db engram.db
```

Bob's read returns nothing. Bob's write into `person:alice` is denied by `engram/write/membership` and exits 1; nothing is stored, and the denial is itself an event. `who-can-read` names alice's scope's readers with the rule that admits each. `log verify` answers UNSIGNED (exit 3): every link holds, but no signed checkpoint covers the log yet.

Note who bob is: the CLI in process, MCP over stdio and `engram serve --insecure-loopback` take `--as` and `--member` as given. Identity is verified only by `engram serve` and `engram mcp --http` with API keys or a token issuer (ADR [0042](docs/decisions/0042-verified-actors.md)).

### Open the terminal interface

```sh
engram tui --db engram.db --root memory --owner alice
```

Without flags or a saved workspace it starts on First run, which asks for a log, a policy and who you are. `?` shows the keys on any screen, `;` opens the command palette, and `q` on Home quits and prints the commands the session ran.

## The terminal interface

`engram tui` puts every command behind one screen (design [`docs/design/tui.md`](docs/design/tui.md), ADR [0044](docs/decisions/0044-cli-tui.md)). It teaches the CLI rather than hiding it: each screen shows the exact `engram ...` command it will run and runs that command, anything that changes state asks first, and quitting prints the session's commands, ready for a script. These screenshots and the recording above come from the same fixture workspace (`make tui-screens`, `make tui-video`); [`docs/design/screens/index.md`](docs/design/screens/index.md) lists every screen, in four themes and at 80 columns.

<p align="center"><img src="docs/design/screens/home.png" alt="engram tui Home: commands grouped under Memory, Policy, Audit, Data, Surfaces and Machine, each with its key, and the selected command's summary, what it changes, its exit codes and the command line it would run" width="100%"></p>

| | |
|---|---|
| <img src="docs/design/screens/read.png" alt="Read results: items in person and team lanes, with the selected item's score, admitting rule and validity window" width="100%"> | <img src="docs/design/screens/write-deny.png" alt="A denied write: the reason 'episodic items are forbidden in team scope', the policy id, and that nothing was stored; the decision is an event in the log" width="100%"> |
| **Read and explain.** The items the reader may see, by scope lane, and the selected item's score and admitting rule. | **A denied write.** The decision first, then the gate's reason and policy id verbatim; nothing was stored. |
| <img src="docs/design/screens/item.png" alt="The item page: the item's state, its provenance tree, its versions and the events naming it" width="100%"> | <img src="docs/design/screens/palette.png" alt="The command palette: a fuzzy search over every command and the interface's own actions" width="100%"> |
| **The item page.** Its state, provenance, versions and every event naming it. | **The palette.** A fuzzy search over every command, its flags and help. |
| <img src="docs/design/screens/simulate.png" alt="Simulate: a recorded workload replayed under the policy and a candidate, totals side by side, and the steps whose decision changed" width="100%"> | <img src="docs/design/screens/grants.png" alt="Grants: the selected item's grants as its owner sees them, one added as a governed change" width="100%"> |
| **Simulate.** A recorded workload under the policy and a candidate, and each decision that changed. | **Grants.** An item's grants as its owner sees them, one added as a governed change. |

More screens, the keys and the accessibility options (`--high-contrast`, `--ascii`, `--reduced-motion`, `--no-color`, line mode) are in [`packages/cli/README.md`](packages/cli/README.md#the-terminal-interface-engram-tui).

## Other ways in

**Any agent harness, one command.** In your project:

```sh
engram mcp install claude-code   # or codex, cursor, vscode, gemini, devin (windsurf), opencode, claude-desktop --user, generic
```

It merges the `engram` MCP server into the config file the harness reads (keeping every other entry, with a backup), installs the Engram skill where the harness reads skills, and writes the five rules that matter most where it always loads instructions. A second run writes nothing; `--print` writes nothing and shows the entry; `--hook` adds the PreToolUse hook on Claude Code and Codex. The agent then needs no human: the skill ([`packages/mcp/skill/engram/SKILL.md`](packages/mcp/skill/engram/SKILL.md)) teaches it to orient, recall, write, correct, audit and recover from every refusal.

**Claude Code and Codex, through MCP.** Working configurations are in [`fixtures/harness/`](fixtures/harness/README.md): [`.mcp.json`](fixtures/harness/claude-code/.mcp.json) and the PreToolUse hook in [`settings.json`](fixtures/harness/claude-code/.claude/settings.json) for Claude Code, and [`config.toml`](fixtures/harness/codex/config.toml) for Codex. `engram hook install claude-code` (or `codex`) merges the hook into the harness's settings with a backup (Codex runs its hook only once the user trusts it in Codex's `/hooks`, and again after each change to it), and the terminal interface's MCP screen prints both configurations for your workspace. Outside pi the guarantee is weaker: MCP reads are filtered, but nothing governs what the harness already holds in its context (ADR [0022](docs/decisions/0022-other-harnesses-through-mcp.md)).

**The HTTP API and the inspector.**

```sh
make ui              # build the inspector once, into packages/ui/dist
engram serve --db engram.db --root memory --owner alice --insecure-loopback --as person:alice --member person:alice
```

Then open `http://127.0.0.1:7313/` for the inspector (scope lanes, the explain view, item pages with a provenance graph, an event table and a version diff, who can read, the twin screens, the grants editor and the approval queue) and `/api/v1/health` for the API. Without `--keys`, `--issuer` or `--insecure-loopback` the server refuses to start.

**pi.** `npm i -g @earendil-works/pi-coding-agent@1.3.0`, then `pi` in the clone: [`.pi/settings.json`](.pi/settings.json) loads the Engram pi package, so the session gets the memory tools, the `engram` skill and the `/engram` prompt template.

**Your own agent.** [`@engram/ai-sdk`](packages/ai-sdk/README.md) for the Vercel AI SDK, or [`@engram/kit`](packages/kit/README.md) to write an adapter for another framework; both reach the plane only through the generated client.

## How it fits together

```
 Harnesses     pi (extension)   Claude Code, Codex (MCP, hooks)   a person (CLI, TUI)   any HTTP client   AI SDK apps
                      \                    |                              |                   |               |
 Surfaces       pi-extension             mcp                          cli + tui         server + ui     kit, ai-sdk
                      \                    |                              |                   |              /
 Engram plane   packages/core: schema, hash-chained event log, policy engine, guards, trust floors, approvals,
                lints, explain, who can read, replay, simulator, distill, offboarding and receipts
                                                        |
 Adapters       packages/adapters: files, Mem0, Letta MemFS, mcp-memory
                                                        |
 Stores         unchanged
```

Logic lives only in `packages/core` and `packages/adapters`. `make api` generates the JSON Schema and the Python types from the schema in `packages/core/src/schema.ts`, and the OpenAPI document and the TypeScript client from the server's route table. The full design, with the write path, the read path, retention, lifecycle, tamper evidence and every interface, is [`docs/architecture.md`](docs/architecture.md).

## Research

The thesis is a systems thesis with pilot-size proofs of concept (ADR [0054](docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md)). It asks what enforcing memory governance at the boundary costs, compared with asking the model to behave. Five hypotheses, H1 to H5, are written in the pre-registration ([`docs/research/preregistration.md`](docs/research/preregistration.md), v1, to be tagged `prereg-v1` before the first paid call, its interim runs on free endpoints following the `prereg-interim` tag; only `prereg-v0` is tagged today), and each is to be answered by a small pilot on real models, under 250 dollars in all; a pilot reports an estimate with its interval and decides nothing. The live runs are the project's last stage, after the `prereg-v1` tag: gate C on 3 January, gate D on 24 January and gate E on 14 February 2027, the paid runs from 1 to 14 February, each after an interim run on a free endpoint registered before it (card PC12). Until then, no claim about how a real model behaves is shown.

A result exists only if `research/scripts/<name>.py` regenerates it from `research/configs/` into `research/results/`, with a row in [`research/results/MANIFEST.md`](research/results/MANIFEST.md) (AGENTS.md rule 9), and `make test-repro` reruns every row and compares hashes. The [results register](docs/research/results.md) explains each row and its status, the [claims ledger](docs/research/claims.md) bounds every claim's wording by its evidence, and [`docs/research/positioning.md`](docs/research/positioning.md) places Engram among related systems. [`research/README.md`](research/README.md) explains how to reproduce a result.

## Repository map

| path | what |
|---|---|
| [`packages/core`](packages/core/README.md) | the plane: schema, events and the chain, policy, guards, approvals, lints, explain, replay, simulator, distill, offboarding. No store I/O, no model calls |
| [`packages/adapters`](packages/adapters/README.md) | files, Mem0, Letta, mcp-memory; the Adapter contract and its conformance suite |
| [`packages/cli`](packages/cli/README.md) | the `engram` command and its terminal interface |
| [`packages/server`](packages/server/README.md), [`packages/ui`](packages/ui/README.md), [`packages/view`](packages/view/README.md) | the HTTP API and the workspace opener; the inspector; the view logic the inspector and the TUI share |
| [`packages/mcp`](packages/mcp/README.md) | the MCP server and the Claude Code and Codex hooks |
| [`packages/pi-extension`](packages/pi-extension/README.md), [`packages/pi-package`](packages/pi-package/README.md) | the pi extension; the distributable pi package with its skill, prompt template and profiles |
| [`packages/tag`](packages/tag/README.md), [`packages/kit`](packages/kit/README.md), [`packages/ai-sdk`](packages/ai-sdk/README.md) | the memory tool definitions every surface shows a model, and the twin answer contract with its AI label and stamp; the framework kit; the Vercel AI SDK adapter |
| [`packages/ingest`](packages/ingest/README.md) | readers of a person's own agent sessions and chat exports (Claude Code, Codex, pi, ChatGPT, Claude), each failing closed; the person's source cache |
| [`packages/bench`](packages/bench/README.md), [`packages/runner`](packages/runner/README.md), [`packages/model`](packages/model/README.md) | benchmark harnesses pinned in `PINS.md`; the experiment runner; the cached, seeded model call and the scripted models |
| [`research/`](research/README.md) | Python: configs, scripts, results, analysis, thesis drafts |
| [`specs/`](specs/README.md) | the Quint model of the commit and erasure protocol |
| `sdk/` | generated JSON Schema, OpenAPI and TypeScript client; do not edit |
| [`docs/`](docs/README.md) | architecture, roadmap, decisions, tasks, design, research, readings, log, conventions |
| [`fixtures/`](fixtures/) | sessions, stores, faults, cassettes, workspaces; regenerated only by `make fixtures` |

## Contributing

Read [`AGENTS.md`](AGENTS.md) in full first, then the required tier of the reading list ([`docs/readings/README.md`](docs/readings/README.md)): it is the operating manual, its rules bind people and coding agents alike, and it lists every command (`make help` and `engram --help` print what is installed). Work is cut into task cards under [`docs/tasks/`](docs/tasks/), one card per pull request, test first ([`docs/conventions/testing.md`](docs/conventions/testing.md)), and every step leaves an entry in [`docs/log/`](docs/log/) ([`docs/conventions/documentation.md`](docs/conventions/documentation.md)). Before a pull request: `make lint`, `make lint-docs`, `make test` and the card's acceptance command; then open it with [the template](.github/PULL_REQUEST_TEMPLATE.md) filled in.

## Links

- [`AGENTS.md`](AGENTS.md): the operating manual, the rules and every command
- [`docs/architecture.md`](docs/architecture.md): the design
- [`docs/roadmap.md`](docs/roadmap.md): phases, gates, weeks and task cards
- [`docs/decisions/`](docs/decisions/README.md): the ADRs
- [`docs/research/preregistration.md`](docs/research/preregistration.md): the registered design
- [`docs/research/results.md`](docs/research/results.md) and [`docs/research/claims.md`](docs/research/claims.md): the results register and the claims ledger
- [`docs/design/tui.md`](docs/design/tui.md): the terminal interface's design
- [`docs/glossary.md`](docs/glossary.md): terms, and how they map to the papers'
- [`docs/compliance/`](docs/compliance/README.md): which test backs which governance claim
- [`docs/brand/`](docs/brand/README.md): the logo kit
- [pi](https://pi.dev): the harness Engram is built on

## Licence

The code is licensed under the Apache License 2.0 ([`LICENSE`](LICENSE), ADR [0020](docs/decisions/0020-licence.md)); the licence of the thesis text and figures is not decided yet. [`NOTICE`](NOTICE) carries the notices that copied code requires, [`docs/absorbed.md`](docs/absorbed.md) registers every copy or port with its source, commit and licence (ADR [0037](docs/decisions/0037-absorbing-open-source.md)), and [`docs/deps.md`](docs/deps.md) lists every dependency with its reason and licence. Benchmark data keeps its own licence, recorded in `packages/bench/PINS.md`. Parts of the tree are under other licences (ADR [0064](docs/decisions/0064-any-licence-terms-on-record.md)): code ported from a copyleft project lives in a package of its own that declares the licence, so far `packages/twin-agpl` (AGPL-3.0), and the register lists every such file.

The thesis methods chapter states that implementation used coding agents under the conventions in `AGENTS.md`, that experiment code and analysis were hand-reviewed, and that every generated component carries tests.

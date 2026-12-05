# ADR 0052: Consent opt-outs are declared in the policy document and match whole words of the content

Status: accepted, 2026-11-29, under the lead's delegation of 2026-11-28 (`docs/tasks/lead-decisions.md`, "The lead's answers, 2026-11-28": new ADRs as needed, none contradicting the set); the lead may overturn it
Deciders: the orchestrating session, under the lead's delegation of 2026-11-28; drafted by card E9.12 of the second absorb plan

## Context

- Card E2.14 put a `consent` block in the policy schema (ADR 0002, decision D2): opt-outs naming a person scope and optionally a topic, a provenance source, a window and carve-outs. Its finding (`docs/log/2026-11-28-e2-14-finding-consent-gaps-for-e9-12.md`) left two choices to card E9.12 and said the first might need an ADR: who declares an opt-out, and how a topic matches an item that has no topic field.
- Builds on ADR 0021 (Twin's person scope, which only its person writes into by membership), ADR 0034 (a grant is the owner's consent), ADR 0040 (trust floors and their owner exemption), ADR 0041 (the Cedar export exports faithfully or refuses) and ADR 0049 (the owner accepts candidates in their own person scope, which the CLI trusts as far as the single-user machine it runs on). It amends none of them.

## Decision

1. **Where an opt-out is declared.** In the policy document the plane decides with. For Twin that is the person's own profile file on their own machine (the twin dogfood). The plane records which policy and version decided and the opt-out's index in every refusal (`engram/write/consent`); it does not record who wrote the opt-out, as it records no author for any other policy field. No command declares one.
2. **How a topic matches.** Deterministically, by whole words: the content's strings (text, a record's keys and string, number and boolean leaves, a procedure's body and tools) are NFKC-normalised, stripped of default-ignorable code points and lower-cased, cut into words of letters, marks and digits, and the topic's words must appear consecutively within one string. No stemming, no synonyms, no model.
3. **Which writes are judged.** Every write that puts content into the scope or makes it live: a first write in any status, a move into the scope, new content, an un-retire, a candidate made active. A same-scope, same-content rewrite that makes it no more live is not judged, so a retire always passes.
4. **What it is.** A control the person's own cooperative agent and tools meet at the write gate, judged at the time a write reaches the plane; not a filter an adversarial writer cannot evade, and not a control over the pi session tree or over what is produced during a window and written later.

## Alternatives considered

- **A per-person consent record with its own events** (a person declares and withdraws opt-outs through a command, each an event naming the declarer). It answers who declared and works on a shared server, but it is a schema change and a new surface; left to a later card.
- **A topic field on MemoryItem.** Exact and cheap to match, but a persisted schema change and a version bump, which the second absorb plan forbids before the tag; and writers would have to set it.
- **Matching by a model** (EverOS leaves `do_not_record` to its extractor model). Catches paraphrase, but the plane never calls a model (AGENTS.md rule 4), and a refusal must be explainable and reproducible.
- **Substring matching.** Catches "healthcare" for "health", and also "wealth" for "health"-like topics; not predictable.

## Consequences

- Known evasions are stated, not closed: plurals and inflections, an accent inside a word, compounds and camelCase, glued digits, split letters, homoglyphs NFKC does not fold, a topic split across writes, and lower case where full case folding differs. They appear in `packages/core/src/policy/consent.ts`, the twin profile's comment and `research/configs/consent-gate.json`.
- An owner cannot accept a covered candidate (ADR 0049) while the opt-out holds.
- The Cedar export refuses a policy that declares an opt-out (ADR 0041).
- Changing this decision needs a new ADR and a `decision` log entry.

## Sources

- `docs/tasks/E9.12.md`, `docs/tasks/absorb-plan-2.md` section 5, entry 22
- `docs/log/2026-11-28-e2-14-finding-consent-gaps-for-e9-12.md`, `docs/log/2026-11-28-e2-14-decision-consent-shape.md`
- EverOS `src/everos/memory/models.py` at e594efe59cc6 (Apache-2.0), `Profile.do_not_record`

## Amendment (2026-12-05, card TW40): a person declares an opt-out on a surface

Accepted, 2026-12-05, by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05; the lead may overturn it (`docs/log/2026-12-05-tw40-decision-consent-declared.md`).

- **Decision 1, for a person's own scope.** "No command declares one" no longer holds for a person scope: its person declares an opt-out of this ADR's shape (a topic, a source, a window, carve-outs, or none, which is every write) with `engram consent declare`, `POST /consent/declare` or the MCP tool `memory_consent_declare`, lists what is held back with `engram consent list` (the inspector's page "Not recorded", the terminal interface's screen "What is not recorded", `memory_consent`), and withdraws one with `engram consent withdraw <id>`. The policy document's opt-outs are unchanged, judged first and named by index as before; no command changes them. A role, team or org scope takes no declared opt-out.
- **Where it lives.** A declared opt-out is a row of the side table `consent_opt_outs` (migration 9; ADR 0038's pattern, no schema_version bump), never a policy field. `Plane.write`, adoption and the promotion gate read a scope's rows only for a write that records content into a person scope, and only when that scope's marks (the events naming it and no item) show a declaration was once made there, so a log with no declaration in the scope asks nothing more than before and decides every write byte for byte as before (`packages/core/test/unit/plane/consent-declared.test.ts`, against a golden made by main's code). A declaration appended on another handle after a write's decision, in the scope it read, makes that write stale at commit (`engram/write/conflict`).
- **Who.** Only the person whose scope it is, from their own person context and acting as user, declares one; anyone else is refused under `engram/consent/owner`, naming no scope. An opt-out only narrows what is recorded, so declaring is a governance act (ADR 0060, decision 4): an agent under delegated authority declares one for its person, as user, attested as delegated, and its route acts as authority. Withdrawing widens what is recorded again, and the restraint an opt-out puts on an agent is not the agent's to lift: only the person acting as user withdraws one. Its route acts as content, so a delegate key's call is the model's and refused, as is the MCP tool's (its next line names the person's command). An id that names no opt-out of the actor's own scope is refused alike for another person's and for none (`engram/consent/unknown`), naming no scope. This is a fifth act an agent cannot finish alone (the Twin plan's section 9 names four); opening it to an agent would need a policy option, which this amendment does not add.
- **The events.** Each declaration and withdrawal, allowed or refused, is one `gate` event that names no item (`engram/consent/declare`, `/withdraw`, `/owner`, `/unknown`, `/duplicate`, `/limit`, and `engram/offboard/erasing` while an offboarding erases the scope). An allowed one names the person scope as source and target, so only that scope's members see it.
- **How a refusal names it.** `declared opt-out <id> of <scope> (<shape>), declared by <actor> at <time>`, where the shape says "a topic", a source, a window and the number of carve-outs. It never repeats the topic's words or the carve-outs', which are what the person asked not to be recorded: they live only in the row, which the person's offboarding deletes, while every event naming the opt-out stays.
- **Erasure.** The table is the first entry of the register of person-keyed side tables (`packages/core/src/side-tables.ts`); an offboarding deletes every row naming the person in the transaction that appends its report, and the deletion report counts them (`erased.side_table_rows`).
- **The Cedar export.** It translates a policy document, not a log. A declared opt-out is not in the policy, so the export of a policy with no opt-outs of its own goes ahead, and a Cedar engine fed it does not see a person's declared opt-outs: its write decisions agree with the plane's only for writes no declared row covers. A deployment that wants consent enforced keeps the plane's gate in the path.
- **Limits.** Decision 4 and the consequences' evasions hold for a declared opt-out as for the policy's. The table's rows are not digested by the hash chain; the events that record each change are. A declared opt-out holds at most 64 per scope, a topic 200 characters, and 16 carve-outs. Decision 1's alternative "a per-person consent record with its own events" is what this amendment builds, without the schema change it feared.

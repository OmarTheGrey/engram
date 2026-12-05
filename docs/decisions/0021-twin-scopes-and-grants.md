# ADR 0021: Twin: person and role scopes, consent grants, handover; offboarding deferred

Status: accepted, 2026-11-02
Deciders: Omar (lead)
Supersedes: the proposal of the same number in `docs/decisions/README.md`

## Context

GateMem's shared-pool leaks; the 1,000 People paper (interview-grounded twins are measurable, and consent and deletion are design); PersonaMem (preferences supersede).

## Decision

Every person has a `person` scope (never readable by others without a grant) and a `role` scope (handed to a successor by event). Grants are explicit, scoped by class, and expire. Twin bootstrapping from an interview is a prompt template in the pi package. Offboarding with a deletion report stays on the kill list.

Amendments made in the review fix pass, 2026-10-25 (PR #5, findings R5-1 to R5-14):

- Decision D4 (finding R5-7, PR #5): the write gate denies (`engram/write/grant`) a grant to `*`, to a bare kind wildcard such as `person:*` or `agent:*`, or with a `*` anywhere but last (a pattern names a kind and a non-empty prefix, such as `agent:claude-code/*`); a grant without `class` or without `expires`, as this ADR requires; and any grant on model or compaction content. The Grant schema still marks `class` and `expires` optional, since changing it is a schema PR (AGENTS.md rule 5); the gate is where the requirement is enforced, and the read filter still honours a grant without them for items that never passed the gate.

Amendments made by cards E9.2 and E9.7, 2026-11-06 (branches `e9-2-twin-profile` and `e9-7-offboarding`; the lead assigned E9.7 off the kill list in the post Gate B plan):

Accepted by the lead on 2026-12-01 ("Accept them all"; `docs/tasks/lead-decisions.md`, "The lead's answers, 2026-12-01", card ADRC's questions; `docs/log/2026-12-01-adrc-decision-lead-accepts-amendments.md`).

- The twin profile (`packages/pi-package/profiles/twin.yaml`, card E9.2) encodes the split: a role context reads role, team and org and never a person scope; a role scope takes no episodic records and no model or compaction content; no grant exists by default.
- Offboarding is implemented (card E9.7, `offboard` in `packages/core/src/plane/offboard.ts`): each role scope the leaver holds is handed to its successor by one `update` event per item the leaver owns (`engram/offboard/handover`: owner becomes the successor, version plus one, rewritten to the store), and the person scope is erased (ADR 0010's amendment of the same day) with a deletion report. Reading the role stays a matter of membership, which the harness supplies. Only a user-sourced member of the person scope and of every role handed over may offboard; without authentication that holds as far as the machine does (ADR 0027).

Amendments made in the review of PR #33, 2026-11-13, accepted by the lead on 2026-11-19:

- A store failure while handing a role over is a decision with its own event: one `update` event of decision `deny` under `engram/write/store-failure`, naming the item and the handover, and the call throws before anything is erased. The items handed over before the failure stay the successor's, so offboarding again once the store recovers completes the handover and the erasure (`packages/core/test/unit/plane/offboard-edges.test.ts`).

Amendments made by card RV4, 2026-11-20 (branch `rv4`; proposed, for the lead's acceptance):

Accepted by the lead on 2026-12-01 ("Accept them all"; `docs/tasks/lead-decisions.md`, "The lead's answers, 2026-12-01", card ADRC's questions; `docs/log/2026-12-01-adrc-decision-lead-accepts-amendments.md`).

- Decision D4 ("model content carries no grants") now holds through adoption: adoption keeps an agent-written item `model` (ADR 0004's amendment of card RV4), so the owner's grant on it is refused after any number of adoptions; before, the re-adoption after every plane write over the files adapter raised it to `import` and the gate accepted the grant (finding of card E9.5). The twin dogfood's report still counts a grant on a raised item as a violation, and a raise under `watch.provenance_raised`, which is 0 on its realistic synthetic log (`packages/core/test/unit/dogfood-report.test.ts`).

## Alternatives considered

No alternatives were recorded beyond the recommendation.

## Consequences

Unblocks E9.1 to E9.5. Changing this decision needs a new ADR that supersedes this one and a `decision` log entry.

## Sources

- `docs/decisions/README.md` (the proposal)

Amendment of 2026-12-05, made by card TW1 under the lead's delegation of 2026-12-03 (decided by the orchestrating session; `docs/log/2026-12-05-tw1-decision-import-keeps-importer-source.md`); the lead may overturn it:

- Decision D4 ("model content carries no grants") now holds through import, as it does through adoption since card RV4. An agent's import keeps the agent's source (ADR 0004's amendment of this date), so its rows are `model` content: the owner may still accept one in the person scope (ADR 0049), but a grant on it is refused under `engram/write/grant`, and no other person reads it. Before, an agent under delegated authority (ADR 0060) imported its own text as `import`, accepted it as the owner and granted it, every step allowed (`docs/log/2026-12-05-tw1-finding-import-launders-model-content.md`; `packages/cli/test/twin-import-source.test.ts`). This holds in process and over `--server` under the loopback waiver; against a server with credentials `memory_import` is refused outright, since the session's model key is not the import actor's (`bindActor`, `packages/server/src/auth.ts`).

Amendment of 2026-12-05, made by card TW9 (accepted, 2026-12-05, by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-05; the lead may overturn it; `docs/log/2026-12-05-tw9-decision-where-the-interview-lives.md`):

- The promise "Twin bootstrapping from an interview is a prompt template in the pi package" is kept, and a template alone does not keep it: a model that relays the person's answers writes them with its own tools, so they are `model` content, the twin's guesses (ADR 0063, decision 4). The interview is a script in core (`packages/core/src/twin/interview.ts`: thirteen questions over eight topics, each filed under a facet and key of the twin profile, card TW6), and every surface asks the same script through two routes (`POST /twin/interview`, `POST /twin/interview/answer`):
  - the person's own surfaces, whose answers are the person's typed words, written verbatim as `user` facts, active and confirmed (held as candidates on request): `engram twin interview` in a terminal, the terminal interface's interview screen, the inspector's interview panel on the viewer's own person lane, and the pi package's command `/engram-interview`, which asks in pi's own input box (a dialog the model neither sees nor fills, and no tool reaches);
  - the pi package's prompt template `/twin-interview`, which introduces the interview, names the command and tells the model not to write the answers itself;
  - over MCP, the prompt `engram_twin_interview` and the tools `twin_interview` and `twin_interview_answer`, whose answers pass through the model and land as the twin's guesses, which the person confirms by answering the question themselves (and, once card TW8 lands, by its confirm).
- A re-answer by the same kind of writer is a new version of its earlier answer's item; the person's answer never rewrites the twin's guess. Card TW7 makes keyed supersession a rule in core.
- Card TW9's review fix pass (2026-12-05): a re-answer in the same words writes nothing (outcome `unchanged`, the grants standing); in other words it carries none of the earlier answer's grants, since a grant was consent to the old wording: the surfaces say who reads the answer before the person answers again and what was dropped after, and the write's event reason says how many grants a new version does not carry, naming no grantee and no content (`judgeWrite`, `packages/core/src/plane/write.ts`, for any rewrite by its owner that drops a grant unexpired at the write's time; no other write's reason changes). An answer made on an earlier answer another session has since changed is refused (`seen`, outcome `conflict`), and a model's held answer is the twin's guess, never the person's own.

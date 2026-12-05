# Twin today: what exists, end to end, and what an employee digital twin still needs

Inventory of 2026-12-05, read from main at `88269a5f` (worktree `twin-research`). Read only: no test was run for this report. Line numbers are as of that commit.

## Executive summary

1. Twin is a governance layer, not yet an agent. What exists is the policy and audit machinery around a person's memory: the twin profile (`packages/pi-package/profiles/twin.yaml`), per-item grants with a governed change operation, who-can-read, consent opt-outs, owner acceptance, offboarding with handover, redaction and crypto-shredding, signed erasure receipts, export, import and subject access.
2. Every one of those is in core and reachable from the CLI, the HTTP API and (since ADR 0060) the MCP agent profile. The inspector covers lanes, grants, who-can-read and approvals only. The pi extension exposes none of them.
3. Nothing answers a colleague, drafts in a person's style, builds a profile, runs an interview, or delegates between twins. The interview template ADR 0021 promised does not exist (`docs/log/2026-12-01-adrc-finding-twin-interview.md`).
4. The biggest structural tension: everything an agent writes is `model` content, which may never be granted (ADR 0021 D4, card E2.15 `engram/grant/held-untrusted`) and never enters a role scope (`twin.yaml` lines 41 to 45). So what a twin learns by itself can neither be shared with colleagues nor handed to a successor.
5. An owner cannot see that a colleague read her granted item: a read event names no scope and is shown only to its maker (`packages/core/src/visible.ts` lines 6 to 17, 377 to 392).
6. Offboarding can be done only by the leaver (`packages/core/src/plane/offboard.ts` lines 105 to 109). The employer side is the roadmap's deferred "Legal and consent design for workplace twins" (`docs/roadmap.md` line 744).
7. The twin dogfood (card E9.5) has its go but has not started. Its run forbids changing `twin.yaml` mid-run (`docs/dogfood.md` line 159).

## Capability table

Status key: **merged** means the code is on main at `88269a5f`. Several cards still say "done on branch ..., awaiting review" in their Status line (E9.10 to E9.16, E9.9b, E9.9c, E2.21 part 2), but their files are on main. The card text is stale, not the code.

| # | Capability | What it does | Code | Tests | Status |
|---|---|---|---|---|---|
| C1 | Twin profile | Person and role scopes. Person takes every source and class. Role takes user, document, tool and import, no episodic. Role context reads role, team and org, never person. No default grants. Grant expiry cap on. Consent block present but commented out. No `erasure.mode`, so redaction only | `packages/pi-package/profiles/twin.yaml` (sources 36 to 45, matrix 56 to 66, cap 137 to 138, consent 139 to 163) | `packages/core/test/unit/profiles/twin.test.ts`, `fixtures/profiles/twin-reads.json`, `packages/pi-package/profiles/tests/twin.yaml` | merged (E9.2, PR #31; values accepted by LD3, 2026-12-03) |
| C2 | Grant shape and read honouring | A grant is `{to, class, mode, expires}` on the item. The gate refuses `*`, a bare kind wildcard, no class, no expiry, or any grant on model, compaction or external content (D4). A grant authorises reads only, whatever its mode. The expiry is capped at 365 days under `grants.expiry_cap` | `packages/core/src/policy/evaluate.ts` (`grantProblem`, `grantDefect`, `GRANT_EXPIRY_CAP_ID`), `packages/core/src/plane/read.ts` | `packages/core/test/unit/plane/write-grants.test.ts`, `packages/core/test/property/grants.test.ts`, invariants 1, 5 and 7 (`packages/core/test/property/invariants.test.ts`) | merged (ADR 0021 D4; ADR 0034 decision 3; E2.21) |
| C3 | Governed grant change | `Plane.changeGrants(actor, itemId, {add, remove}, at)`. Owner only, user-sourced, item not retired. Bumps the version in place and appends one `update` event `engram/grant/change`. Also refuses a grant on held, owner-accepted content (`engram/grant/held-review`) and on content that ever held untrusted kinds (`engram/grant/held-untrusted`) | `packages/core/src/policy/grants.ts`, `packages/core/src/plane/grants.ts`, `packages/core/src/plane/write.ts` lines 238 to 300 | `packages/core/test/unit/plane/grants.test.ts`, `grant-after-acceptance.test.ts`, `packages/adapters/test/plane/grants-files.test.ts`, `rv4-files.test.ts`, `test/e2e/twin.e2e.test.ts` | merged (E9.4 #44, RV4 #58, RV7, E2.15, E9.9c) |
| C4 | Grant disclosure | The owner sees every grant. Anyone else sees only the grants naming them, in every answer core gives | `packages/core/src/visible.ts` (`grantsShownTo` 171, `disclosedItem` 194) | RD1's tests; `packages/ui/test/twin.test.ts` | merged (RD1) |
| C5 | Who can read | A symbolic reader set for an item or a scope. Each entry carries the matrix row or grant that admits it. Answered only to someone who may read the item; grantees named to the owner only. Appends no event. Answers who *can* read, never who *did* | `packages/core/src/plane/who-can-read.ts` | `packages/core/test/property/who-can-read.test.ts`, `packages/cli/test/who-can-read.test.ts`, `packages/ui/test/who-can-read.test.ts`, `test/e2e/who-can-read.e2e.test.ts` | merged (E2.13, #97) |
| C6 | Owner accepts in own person scope | Owner, user-sourced, promotes a semantic candidate of their own person scope (`engram/promote/owner-person`). Refused when the item carries a live grant and a guard or the screen held it. Never raises trust | `packages/core/src/policy/promotion.ts` (`ownCandidate`, `evaluatePromotion`), `packages/core/src/oracle.ts` | `packages/core/test/unit/plane/owner-accepts.test.ts`, `packages/server/test/owner-accepts.test.ts`, invariant 2 | merged (E9.9 #125, E9.9b, E9.9c; ADR 0049) |
| C7 | Consent opt-outs ("do not record") | Opt-outs declared in the policy document: by topic (whole-word match), by source, or by window (Incognito), with carve-outs. A covered write is denied under `engram/write/consent`, and the reason names the opt-out, never the content | `packages/core/src/policy/consent.ts`, `evaluate.ts`, `load.ts` | `packages/core/test/unit/policy/consent.test.ts`, `packages/core/test/property/consent.test.ts`, `packages/cli/test/consent.test.ts`; result `research/results/h1-consent-gate.json` | merged (E9.12; ADR 0052). No command declares an opt-out |
| C8 | Offboarding | Hands each role scope the leaver holds to a named successor (owner rewritten, version plus one, `engram/offboard/handover`). Erases the person scope from store, projection and log bodies (`engram/offboard/erase`). Writes a content-free deletion report. Frozen while erasing; cross-handle safe | `packages/core/src/plane/offboard.ts` (`offboard` 893, request 174, report 181) | `packages/core/test/unit/plane/offboard.test.ts`, `offboard-edges.test.ts`, `packages/core/test/replay/erasure.test.ts`, `fixtures/profiles/offboarding.json`, `make verify-spec` (`specs/commit.qnt`) | merged (E9.7 #33, E2.6, E1.7) |
| C9 | Crypto-shredded erasure | Under `erasure.mode: shred`, person-scope content is sealed under a per-person data key wrapped by an operator key. Offboarding destroys the key. Redaction stays the default | `packages/core/src/crypto/{keys,seal,sealed,rotate,digest-key}.ts`, `packages/adapters/src/files/sealed.ts`, `packages/server/src/operator-key.ts` | `packages/core/test/unit/crypto/keys.test.ts`, `seal.test.ts`, `seal-review.test.ts`; result `research/results/h3-erasure-residue-shred.json` | merged (E9.11, E9.13, OKP; ADR 0051). Off in `twin.yaml` |
| C10 | Signed erasure receipt | `engram erase --receipt` signs a content-free Ed25519 statement. `engram verify-receipt` rereads log and stores and answers unchecked, valid or invalid | `packages/core/src/receipt.ts`, `packages/server/src/erase.ts`, `packages/cli/src/erase.ts` | `packages/core/test/unit/receipt.test.ts`, `packages/cli/test/erase.test.ts`; result `research/results/h3-erasure-receipt.json` | merged (E9.14) |
| C11 | Portable export and import | Export: a bundle of the actor's own items with events, optionally age-encrypted. Import: each row a candidate by `import:<importer>`, never above `import` trust, no grants. `--claude` takes a pasted Claude memory list | `packages/core/src/portable.ts`, `packages/core/src/plane/export.ts`, `packages/cli/src/import/` | `packages/core/test/unit/portable.test.ts`, `portable-import.test.ts`, `packages/cli/test/import-export.test.ts`, `claude-memory.test.ts` | merged (E9.8 #104) |
| C12 | Subject access export and Article 30 record | The person's own bundle plus a closure report of derived items, and a record of processing per scope | `packages/core/src/portable.ts` (`subjectAccessReport` 490, `subjectAccessOf` 555), `packages/core/src/audit/ropa.ts` | `packages/cli/test/subject-export.test.ts` | merged (E9.16) |
| C13 | Approval queue | A projection over the log. A person route must name `owner` | `packages/core/src/plane/approvals.ts` | `packages/core/test/property/approvals.test.ts` (tenth invariant) | merged (E2.19, E8.8; ADR 0053) |
| C14 | Supersession | A plan to close older versions, so preferences supersede (ADR 0021's PersonaMem context) | `packages/core/src/supersede.ts` | card L6 tests | merged (L6) |
| C15 | Twin screens (inspector) | Lanes grouped into person, role, shared and granted. Per-item grants editor through `/grants`. Item page with who-can-read. Approvals queue | `packages/view/src/view.ts` (`laneGroups` 173), `packages/ui/src/App.tsx` (`Lanes` 414, `Grants` 504), `packages/ui/src/WhoCanRead.tsx`, `Queue.tsx` | `packages/ui/test/twin.test.ts`, `test/e2e/twin.e2e.test.ts` (8 cases), `fixtures/workspaces/twin/workload.json` | merged (E9.4) |
| C16 | TUI screens | Grants editor, who-can-read, export, subject export, import, erase, keys, review queue | `packages/cli/src/tui/screens/grants.ts`, `who.ts`, `data.ts` (subject export 84, erase 98), `review.ts` | TUI frame tests, `test/e2e/tui.e2e.test.ts` | merged (E8.15b to d) |
| C17 | MCP agent profile under delegated authority | 33 route tools plus 19 CLI tools. Content writes act as the principal with source `model`. Governance acts (`memory_grants`, `memory_approve`, `memory_promote`, `memory_erase`) act as the same principal with source `user`, behind confirm tokens, and are attested `delegated` | `packages/mcp/src/agent/tools.ts`, `profile.ts`, `kit.ts`; `packages/cli/src/tools/workspace.ts` (import 99, export_subject 163, erase 244) | `packages/mcp/test/`, `test/e2e/mcp.e2e.test.ts` | merged (E8.18, E8.20; ADRs 0060, 0062) |
| C18 | pi package | Wires the twin profile through `ENGRAM_POLICY`. Recalls before each user prompt. Four memory tools. `engram` skill and `/engram` prompt (explain, lint, simulate, policy). No twin-specific prompt | `packages/pi-package/src/{extension,config}.ts`, `prompts/engram.md`, `skills/engram/SKILL.md`; recall in `packages/pi-extension/src/extension.ts` 551 to 580 | `packages/pi-package/test/install.test.ts`, `test/unit/templates.test.ts` | merged (PX3) |
| C19 | Interview bootstrap | ADR 0021 line 13: "Twin bootstrapping from an interview is a prompt template in the pi package" | none (`packages/pi-package/prompts/` holds only `engram.md`) | none | **missing** (consistency F13, backlog line 390) |
| C20 | Procedures from work traces (Distill) | Induces SKILL.md candidates from pi sessions (provenance `model`) and admits them only after replay validation. `Plane.distill` itself is not implemented (`/distill` answers 501) | `packages/core/src/distill/induce.ts` (kind `model`, 597), `packages/runner/src/induce.ts`, `replay-validate.ts` | D1 to D5 tests | partial for Twin: procedures only, model kind |
| C21 | Harness memory discovery | Counts the harness memory files outside every store root (counts only, no content) and warns in `doctor` | `packages/core/src/discover.ts`, `packages/cli/src/discover.ts` | `packages/core/test/unit/discover.test.ts`, `packages/cli/test/doctor-discover.test.ts` | merged (E9.10) |
| C22 | Twin dogfood kit and violation report | Replays a member's log through the invariants' oracle. Counts reads, grants, denials and violations. Content-free | `packages/core/src/dogfood.ts`, `packages/core/scripts/dogfood-report.ts`, `docs/dogfood.md` 11 to 220, `docs/dogfood-runbook.md` 126 to 153 | `packages/core/test/unit/dogfood-report.test.ts`, `oracle-grants.test.ts` | kit merged (#48). The two weeks have not started (`docs/tasks/E9.5.md`) |
| C23 | Audit report | A DSSE-signed, content-free statement of a log window | `packages/core/src/audit/report.ts`, `dsse.ts`, `packages/cli/src/audit.ts` | `packages/core/test/unit/audit/report.test.ts` | merged (E9.15). Generic, not Twin-specific |

## Surfaces matrix

Y means exposed, n means absent, p means partial. "MCP" is the agent profile (`engram mcp --tools agent`, the default). The c7 profile has only four tools.

| Capability | core | CLI | TUI | HTTP | inspector | MCP | pi ext |
|---|---|---|---|---|---|---|---|
| Write and read a person's memory | Y | Y `write`, `read` | Y | Y `/items`, `/read` | p (read lanes only, no write or edit) | Y `memory_write`, `memory_read` | Y (4 tools plus recall before each prompt) |
| Lanes, person versus role | n (view logic in `packages/view`) | n | p (`scopes`) | Y `/scopes` | Y | p `memory_context` | n |
| Grant change | Y `changeGrants` | Y `grants` | Y | Y `/grants` | Y editor | Y `memory_grants` (delegated, confirm) | n |
| Who can read | Y | Y `who-can-read` | Y | Y `/who-can-read/*` | Y item page | Y `memory_who_can_read` | n |
| Who did read (owner access log) | n | n | n | n | n | n | n |
| Owner acceptance and approvals | Y | Y `promote --review`, `review` | Y | Y `/promote`, `/approvals/*` | Y queue | Y `memory_approve` (delegated) | n |
| Consent opt-outs | Y (policy file) | p (`policy`, `simulate` only) | n | p `/policy/test` | n | p `memory_policy_test` | n |
| Offboarding and erasure | Y `offboard` | Y `erase` | Y Data | Y `/erase` | n | Y `memory_erase` | n |
| Erasure receipt verify | Y | Y `verify-receipt` | Y | p (`/erase` returns the unsigned statement) | n | Y `engram_verify_receipt` | n |
| Export bundle | Y `Plane.export` | Y `export` | Y | Y `/export` | n | Y `memory_export` | n |
| Subject access export | Y | Y `export --subject` | Y | Y `/export/subject` | n | Y `memory_export_subject` | n |
| Import (bundle, Claude list) | Y (pure helpers) | Y `import` | Y | p (an `import`-sourced credential on `/items`, `servedImport`) | n | Y `memory_import` | n |
| Discover harness memory | Y (pure) | Y `discover`, `doctor` | Y | n | n | Y (machine toolset) | n |
| Dogfood report | Y | p (`make dogfood-report`) | n | n | n | n | n |
| Interview, profile, answering, style, delegation | n | n | n | n | n | n | n |

Sources: route table `packages/server/src/routes.ts` (grants 392, who-can-read 409 and 421, export 489, export/subject 517, erase 544). Inspector calls, from a grep of `packages/ui/src`: approvals, diff, events, findings, grants, knowledge, procedures, read and who-can-read/item. It never calls `/items`, `/supersede`, `/export`, `/erase` or `/policy`. MCP list: `packages/mcp/src/agent/tools.ts` 354 to 1361, ADR 0060 decision 3, ADR 0062 decision 12.

## Gaps against the employee-twin goal

### G1. "Ask Dana's twin a question as a colleague"

- **Exists.**
  - Dana can grant an item to `person:sam`, and the read filter returns it to Sam until it expires (C2, C3).
  - `@engram/kit` and `@engram/ai-sdk` give governed recall for a fixed actor, forced to source `model` (`packages/kit/README.md`, "The actor is fixed at construction").
  - Verified actors exist for a shared server (ADR 0042 decision 2: a keys file or subjects file maps a credential to `{id, level, memberships, source}`).
- **Missing.**
  - An answering agent, or a route, that takes a colleague's question and answers it.
  - A recorded link between question, items used, asker and answer.
  - The reading rule itself. If the twin reads as `person:dana`, it sees her whole person scope, and the leak happens in the model's answer, after the plane's read filter. The safe composition is to read *as the asker* (Sam's actor), so only Dana's grants to Sam admit items. That needs no core change.
  - **Most of what a twin knows cannot be granted at all.** Agent-written items are `model`, and any item that ever held model content is refused a grant for good (`packages/core/src/plane/write.ts` 238 to 300; `docs/dogfood.md` limit 4).
  - Grants are one item at a time, of one class, for at most 365 days. There is no grant by topic or facet.
  - A grant works only on the log it was made in (`docs/dogfood.md` limit 6). Colleagues on other machines need one shared `engram serve`.
- **Attach points.**
  - The answering loop: `packages/kit/src/index.ts`, `packages/ai-sdk/src/index.ts`, or a new harness package. Not core, since the plane never calls a model (rule 4).
  - Reading as the asker: `Plane.read` in `packages/core/src/plane/read.ts`, as it is.
  - Shared server identity: `packages/server/src/auth.ts`, `keys.ts`.
  - A grant by facet would be a schema change, its own PR (rule 5). ADR 0052 already rejected a topic field on MemoryItem (alternatives, line 21).

### G2. "Dana reviews what her twin said and to whom"

- **Exists.**
  - Every read is an event with `item_ids`.
  - Who-can-read answers who *may* read (C5).
  - Delegated MCP acts are attested `delegated` in `event_attestations` (ADR 0060 decision 5).
  - The dogfood report counts reads by others and items returned only through a grant, from the raw log (`packages/core/src/dogfood.ts`).
- **Missing.**
  - **Dana cannot see who read her items.** A read event names no scope, so it is shown only to its maker (`packages/core/src/visible.ts` lines 6 to 17; `eventVisibleTo` 377 to 392). Sam's read of Dana's granted item is invisible on Dana's timeline.
  - The plane records reads, not answers. What the twin *said* is model output outside the plane.
  - An event records the actor's id only, not its source (backlog line 145), so Dana's act and her twin's look alike. The attestation rows that tell them apart have no route (ADR 0060 decision 5, "a route that shows the attestation rows is a backlog row").
- **Attach points.**
  - An owner access log as a projection over the log, in the pattern of `packages/core/src/plane/approvals.ts` (ADR 0053) and `findings.ts` (ADR 0055).
  - A disclosure rule in `packages/core/src/visible.ts`. This changes ADR 0034 decision 9 and ADR 0047 decision 4 disclosure, so it needs an ADR.
  - A route in `packages/server/src/routes.ts` and a screen in `packages/ui`.
  - An answer record. Two options: a model-content write into Dana's person scope (allowed there), or a new event op, which is a schema change (rule 5).

### G3. "Dana's twin drafts in her style"

- **Exists.** Nothing style-specific. Recall before the prompt in pi (`packages/pi-extension/src/extension.ts` 551 to 580). Procedural items and SKILL.md induction (C20).
- **Missing.**
  - Style exemplars, or a style profile item convention.
  - A drafting skill or prompt.
  - Any evaluation.
- **Constraints.**
  - The plane never calls a model (rule 4), so drafting lives in the harness.
  - The schema has no facet field. A structured `content` record can carry one without a schema change.
  - A style or persona benchmark is not in the pre-registration (AGENTS.md line 206).
- **Attach points.** `packages/pi-package/prompts/`, `packages/pi-package/skills/`, `packages/mcp/src/skill.ts`, `packages/ai-sdk/src/index.ts`.

### G4. "A successor inherits the role"

- **Exists.** C8 to C10 on every surface but the inspector and pi.
- **Missing.**
  - **Only the leaver may offboard.** The actor must be a user-sourced member of the person scope and of every role handed over (`packages/core/src/plane/offboard.ts` 105 to 109, deny `engram/offboard/membership` 158). There is no employer or administrator path. That is exactly the deferred "what an employer may grant itself" (`docs/roadmap.md` 744).
  - **The plane does not make the successor a member.** The harness, keys file or subjects file does that (ADR 0021 amendment, line 24; ADR 0042 decisions 2 and 3).
  - **The role scope will be nearly empty in practice.** It refuses model and episodic content (`twin.yaml` 41 to 45), and the agent writes as `model`. Model content never leaves the person scope (ADR 0049 decision 4, line 19). The dogfood does not exercise roles at all (`docs/dogfood.md` 212).
  - No handover briefing for the successor, no partial handover, no successor review step.
  - Grants that name the leaver as grantee stay until they expire (ADR 0034, "Offboarding and adoption", line 31).
  - Erasure under the twin profile is redaction only: `erasure.mode` is not set in `twin.yaml`.
  - The inspector has no offboarding screen.
- **Attach points.**
  - An authority rule for offboarding: `packages/core/src/plane/offboard.ts` and a policy block in `packages/core/src/policy/load.ts`, with an ADR.
  - A briefing: a pure projection in core over the handed-over items, built from the deletion report.
  - Server side: `packages/server/src/erase.ts`.
  - Inspector: `packages/ui/src/App.tsx`.

### G5. "Dana builds her twin from an interview plus her work traces"

- **Exists.**
  - Import of a bundle or a pasted Claude memory list, then owner acceptance (C11, C6).
  - Procedure induction from pi sessions (C20).
  - Discovery counts of native harness memory (C21).
- **Missing.**
  - **The interview template.** ADR 0021 line 13 promises it; nothing exists (consistency F13 at `docs/decisions/consistency.md` 380; backlog line 390).
  - **Ingestion of work traces** (mail, documents, tickets, reviews). Research exists in `docs/research/absorb/11-ingestion.md`; backlog line 227 puts ingestion after Gate D.
  - `Plane.distill` is not implemented (`packages/core/src/plane.ts` 667).
- **Constraints.**
  - Extraction by a model must run outside the plane with an injected `ModelCall` (rule 4).
  - Anything extracted is `model` content: person scope only, never grantable, never a role item.
  - A path that keeps the person's own words shareable: the person's verbatim answers enter through a user-sourced or import write, then owner acceptance. Note that a pasted Claude list claims kind `import` (`packages/cli/src/commands.ts` 1660).
- **Attach points.** `packages/pi-package/prompts/` (a new twin interview template), `packages/cli/src/import/`, `packages/core/src/distill/`, `packages/runner/src/induce.ts`.

### G6. "Dana sees and edits what her twin knows about her (a profile)"

- **Exists.**
  - Person lane, item page, provenance graph, diff and who-can-read in the inspector.
  - CLI `write`, `supersede`, `retain`, `export`, `export --subject`.
  - Consent opt-outs (C7).
- **Missing.**
  - A profile view: an aggregated, facet-organised "what my twin believes about me".
  - The inspector cannot write, edit, retire or supersede an item; it calls none of those routes.
  - **Consent has no surface.** Opt-outs live only in the policy file and no command declares one (ADR 0052 decision 1, line 13).
  - Withhold, a read-time suppression, is not built. It needs a schema field (`docs/research/absorb/09-twin-privacy.md` 48 to 53).
  - A consent record with its own events was left to a later card (ADR 0052 alternatives, line 20).
- **Attach points.** `packages/view/src/view.ts`, `packages/ui/src/App.tsx`, `packages/core/src/policy/consent.ts`. A consent record is a schema PR (rule 5).

### G7. "Twin to twin delegation"

- **Exists.**
  - A grant may name an agent pattern such as `agent:claude-code/*` (ADR 0021 D4, line 17).
  - Delegated authority, but for the same principal only (ADR 0060 decision 4, line 56).
  - The analysis in `docs/research/absorb/18c-multi-agent-sharing.md`: delegation is expressible as membership attenuation with no schema change.
- **Missing.**
  - Grants authorise reads only (ADR 0034 decision 3, line 15), so one twin cannot write to or task another.
  - No request or response protocol between twins.
  - No `delegated_by` record (18c, AB-GAP3-5: a schema change).
  - No delegation invariant (AB-GAP3-2).
  - Delegated authority over `engram mcp --http` is refused (backlog line 493).
  - The never-sent ADR AB-GAP3-1, "agents and delegation without schema" (18c).
- **Attach points.** `packages/core/src/actor.ts`, `packages/mcp/src/agent/profile.ts`, `packages/core/test/property/invariants.test.ts`, a new harness package for the protocol.

### G8. Cross-cutting: demo readiness

- **Workspace.** The only seeded Twin workspace is `fixtures/workspaces/twin/workload.json`, built for the e2e test. There is no Dana story or demo run book. The run books cover the dogfood only (`docs/dogfood-runbook.md`).
- **Identity.** Identity is self-asserted under `--insecure-loopback` (`docs/dogfood.md` limit 5). A credible colleague demo needs `engram serve --keys`, and each colleague needs an actor in the keys file.

## Constraints and prior decisions

### Rules in AGENTS.md

- **Rule 1** (line 160): logic lives in core. A twin's answering, sharing or profile rules that decide anything belong in `packages/core`; surfaces only call.
- **Rule 4** (line 163): the plane never calls a model. Interview extraction, answering and drafting are harness work with an injected `ModelCall`.
- **Rule 5** (line 164): a schema change is its own PR. That covers facet or topic fields, `delegated_by`, Withhold and consent records.
- **Rule 12** (line 171): dogfood content never leaves the machine. A demo cannot use a member's real twin.
- **"What not to do"**:
  - no store-specific branch in core (203);
  - no pi in core, adapters, tag, kit or ai-sdk (204);
  - no benchmark not in the pre-registration (206).

### Twin decisions and ADRs

- **Role contexts never read a person scope.** `twin.yaml` 11 to 14 and 60 to 61; enforced in event visibility too (`packages/core/src/visible.ts` 12 to 14).
- **Model content carries no grants.** ADR 0021 D4 (line 17) and RV4 amendment (line 34).
- **Held-untrusted is permanent.** Anything that ever held model, compaction or external content stays ungrantable, through lineage too (`packages/core/src/plane/write.ts` 238 to 300; ADR 0034 note of 2026-12-03, line 97).
- **ADR 0021 line 13:**
  - the interview template is promised and unbuilt;
  - "Offboarding ... stays on the kill list" is superseded by the amendment at line 24.
- **ADR 0034:**
  - decision 2 (line 14): a grant change is the owner's and user-sourced only;
  - decision 3 (line 15): reads only, a 365-day cap;
  - decision 8 (line 20): "No MCP tool and no pi tool".
- **ADR 0049:**
  - decision 2 (line 17): no owner acceptance of episodic or procedural candidates;
  - decision 3 (line 18): "never through an agent ... neither surface exposes promotion at all".
- **ADR 0034 and ADR 0049 are in effect overtaken by ADR 0060.** ADR 0060 decision 4 (line 56) makes the MCP launch principal's governance acts user-sourced, so through the agent profile an agent can grant and accept. Neither ADR carries an amendment saying so (no reference to 0060 in 0021, 0026, 0034 or 0049). The dogfood run book tells members not to let the agent grant (`docs/dogfood-runbook.md` 152).
- **ADR 0052:**
  - opt-outs only in the policy document (line 13);
  - matching by whole words, no model (line 14);
  - a consent record and a topic field rejected for now (lines 20 to 21).
- **ADR 0051 decision 8** (line 24): "decision 38a", the merging content hashes of erased records, are never shredded. Twin's erasure claim must state that hashes survive.
- **ADR 0053 decision 12** (line 30): a person route must name `owner`.
- **ADR 0042 decision 3** (line 22): claims never widen a grant or a membership. Group or role claims from an IdP cannot make someone a successor.
- **ADR 0054** (decisions 1, 4, 6 and 9, lines 19 to 27):
  - a systems thesis with pilots;
  - under 250 dollars of live spend;
  - "the plane, its presets, the conditions ... do not change".
  - Twin work must not move a registered preset or a MANIFEST row. The grant cap stays off in registered presets (ADR 0034 line 87; lead-decisions line 399).

### Roadmap and pre-registration

- **Deferred** (`docs/roadmap.md` 744): "Legal and consent design for workplace twins ... what an employer may grant itself, deletion proofs, regional rules ... the first post-degree workstream". Also deferred: harness-native plugins (748) and enterprise SSO and key custody (746).
- **Kill list and cut order** (`docs/roadmap.md` 724 to 740):
  - the product lane is cut first;
  - E9.8 and E2.13 are in the absorb cut order (738);
  - Twin offboarding was kill list item 1 and is done (734).
- **Pre-registration line 456:** erasure residue (X19, U7) is a descriptive check, not H6. A Twin hypothesis would change the Holm family.

### Dogfood and Gate D

- **The twin profile is frozen for the dogfood run.** Gate D (`docs/roadmap.md` 176, 24 January 2027) needs the Twin profile in daily use with zero violations. The two weeks are W14 to W15, 4 to 17 January (`docs/roadmap.md` 360). `twin.yaml` and the flags must not change mid-run (`docs/dogfood.md` 159). The report's landing checks are turned on only after the run (backlog line 147). Any Twin change that edits `twin.yaml` should land before the members start or after 17 January.

### Open backlog rows that bind Twin

| Line | Row |
|---|---|
| 124 | Claude Code's own memories cannot be granted |
| 133 | A first write naming another owner reads as that person's consent |
| 145 | Events record no actor source |
| 207 | `changeGrants` takes no expected version |
| 273 | Core does not state whether the grants shown are all of them |
| 390 | The interview template |
| 432 | The dogfood report does not judge accept-then-grant |
| 493 | Delegated authority over HTTP |

## Open questions

1. **Suspected laundering path, not tested.** Through the MCP agent profile:
   - The agent calls `memory_import` with a `claude` file it wrote. Rows claim kind `import` (`packages/cli/src/commands.ts` 1660), and `importActor` ignores the importer's `model` source (`packages/core/src/portable.ts` 97 to 104, 205 to 212).
   - It then accepts the rows under delegated authority (`memory_approve`, ADR 0060 decision 4).
   - It then grants them (`memory_grants`). `held-untrusted` covers only model, compaction and external content, and `held-review` never fires under `twin.yaml`, which has no content guards.

   If confirmed, agent-authored text reaches a grantee as the owner's consented import. A test in `packages/mcp/test/` or `packages/cli/test/` would settle it.
2. **Who speaks for an employer?** Should offboarding, role membership and grants on role items allow an organisation actor (an admin) under policy, or stay person-only until the deferred legal design? This decides G4 and needs an ADR.
3. **Should an owner see reads of her own items by grantees?** It is a disclosure change against ADR 0047 decision 4 and ADR 0034 decision 9 (G2).
4. **Should twin knowledge the person has reviewed become shareable?** Today held-untrusted is permanent. Should owner review lift it, for example by a new id with an explicit lineage break recorded as an event? This is the crux of G1, G4 and G5, and it reverses a rule the lead accepted (E2.15), so it needs an ADR.
5. **Do the ADRs need a consistency pass?** ADR 0034 decision 8 and ADR 0049 decision 3 should be amended to cite ADR 0060's delegated authority. Card ADRC's consistency table does not list this pair.
6. **Are three backlog rows stale?**
   - "Offboarding on the served surfaces" (backlog line 421) says offboarding has no HTTP route, but `POST /erase` exists (`packages/server/src/routes.ts` 544, card E8.20).
   - "Offboarding coverage" (line 70) says the invariant suite never calls `offboard`, but AGENTS.md's `make test-invariants` line says invariant 1 runs with an offboarding among its operations since E2.6.
   - Card Status lines E9.10 to E9.16 say "awaiting review" while their code is on main.
7. **Should Twin turn on shredding?** Is `erasure.mode: shred` meant for the twin profile? It is off, so a Twin demo of "provable erasure" would need the profile changed, which the dogfood window constrains.
8. **Is a demo inside the thesis scope?** A twin answering service, style drafting and interview extraction all call models. Either they fit under ADR 0054's pilot budget and pre-registration rules, or they are post-degree product work outside `research/`.

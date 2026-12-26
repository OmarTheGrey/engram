# The frozen products' screens

Engram Twin and Engram Distill are frozen (ADR 0072) and are no part of the Govern console, on the lead's words of 2026-12-26 (docs/log/2026-12-26-gv24-decision-govern-only.md). Nothing of them was deleted. This page says where their screens' code is, how it is tested, and which route, tool and command each held, so that the console's own document ([govern-console.md](govern-console.md)) need not name them.

## Where the code is

- `packages/ui/src/frozen/types.ts` is the seam: what a build may add to the console. `#frozen` (`packages/ui/package.json`, `imports`) resolves to `off.ts`, which is null, in every build but one, so the bundle `engram serve` serves holds none of their code, styles or words.
- `make ui-frozen` (`vite build --mode frozen`) resolves it to `on.tsx` instead and builds into `packages/ui/dist-frozen`, which nothing serves but their own browser tests: `procedures`, `twin`, `twin-ask`, `consent`, `disclosures`, `approvals-batch`, `ask-queue` and `frozen` under `test/e2e/`. `make test-e2e` builds both.
- Their pages' addresses are `packages/view/src/frozen-pages.ts`. The terminal interface, the command line, the MCP server and the routes are as they were.

To bring one back, move its page from `FROZEN_PAGES` to `CONSOLE_PAGES` and its part from `frozen/on.tsx` to the page it belongs on.

## Who was told stays

`/twin/disclosures` has the name of a frozen product and the content of Govern: it records every read someone else made of a person's items through a grant, with who, how they were verified and which grant. The console's Who was told shows those reads and only counts the entries that are none.

## Every route, tool and command of theirs

| Route | Part | Where it was, or why it had no place |
|---|---|---|
| `/approvals/batch`, `/approvals/answer` | frozen | Approval queue |
| `/twin/held`, `/twin/held/release`, `/twin/held/edit`, `/twin/hold/marks`, `/twin/hold/mark`, `/twin/hold/unmark` | frozen | Approval queue: held answers and review first |
| `/procedures`, `/procedures/check`, `/procedures/admit` | frozen | Procedures |
| `/consent`, `/consent/declare`, `/consent/withdraw`, `/consent/seen` | frozen | Not recorded |
| `/twin/profile`, `/twin/facts`, `/twin/confirm`, `/items`, `/withholds`, `/withhold`, `/withhold/release` | frozen | Twin profile: read, correct, confirm, retire and withhold a line |
| `/twin/ask`, `/twin/ask-person`, `/twin/asks` | frozen | Ask a twin |
| `/twin/interview`, `/twin/interview/answer`, `/twin/voice`, `/twin/voice/label`, `/twin/voice/lock`, `/twin/voice/seen` | frozen | Workspace, on the viewer's own lane |
| `/pause`, `/resume` | frozen | Withheld and paused |
| `/notices`, `/notices/seen` | frozen | Delegation: what an agent did for its person, and marking it seen |
| `/twin/grants` | frozen | Facet grants |
| `/distill` | frozen | Distill |
| `/twin/answer/evidence`, `/twin/answer`, `/twin/voice/prompt` | frozen | A responder's or a drafter's calls, made with a model; the console calls none. What they lead to is in the queue and Who was told |
| `/twin/voice/write`, `/twin/voice/label-hidden` | frozen | An agent learns a voice and labels its own drafts; the person reads and locks the voice on the Workspace |
| `/twin/delivered` | frozen | An agent collects an answer released to its person; a person asks again on Ask a twin |
| `/twin/confirm/check` | frozen | The decision a confirmation would get; the page asks for the confirmation and shows the decision |

| MCP tool | Part | Where it was, or why it had no place |
|---|---|---|
| `twin_fact`, `twin_confirm`, `twin_profile`, `twin_withholds`, `twin_withhold` | frozen | Twin profile |
| `memory_approve_batch`, `twin_hold`, `twin_held` | frozen | Approval queue |
| `memory_procedures`, `memory_procedure_check`, `memory_procedure_admit` | frozen | Procedures |
| `memory_consent`, `memory_consent_declare`, `memory_consent_withdraw` | frozen | Not recorded |
| `twin_ask`, `twin_ask_person` | frozen | Ask a twin |
| `twin_interview`, `twin_interview_answer`, `twin_voice`, `twin_voice_lock`, `twin_voice_seen`, `twin_voice_label` | frozen | Workspace, on the viewer's own lane |
| `twin_notices` | frozen | Delegation |
| `twin_grant_facet` | frozen | Facet grants |
| `engram_ingest_scan`, `memory_ingest` | frozen | Import and ingest |
| `memory_distill` | frozen | Distill |
| `twin_answer_evidence`, `twin_answer`, `twin_voice_learn`, `twin_voice_confirm`, `twin_voice_draft`, `twin_voice_hide_label` | frozen | An agent's own work with a model; the console calls none. The person reviews held answers in the queue and locks a voice on the Workspace |
| `twin_delivered` | frozen | An agent collects an answer released to its person; a person asks again on Ask a twin |

| Command | Part | Where it was, or why it had no place |
|---|---|---|
| `review answer`, `twin hold list`, `twin hold mark`, `twin hold unmark`, `twin held list`, `twin held release`, `twin held edit`, `twin held decline` | frozen | Approval queue |
| `consent list`, `consent declare`, `consent withdraw`, `consent seen` | frozen | Not recorded |
| `withhold list`, `withhold set`, `withhold release`, `twin profile`, `twin confirm` | frozen | Twin profile |
| `twin voice`, `twin interview` | frozen | Workspace, on the viewer's own lane |
| `twin ask`, `twin ask-person`, `twin asks` | frozen | Ask a twin, Who was told |
| `pause`, `resume` | frozen | Withheld and paused |
| `notices list`, `notices seen` | frozen | Delegation |
| `grants --facet` | frozen | Facet grants |
| `ingest scan`, `ingest stage` | frozen | Import and ingest |
| `twin answer`, `twin delivered` | frozen | An agent's own work, with a model or for its person; the person reviews held answers in the queue and asks again on Ask a twin |

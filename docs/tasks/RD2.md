# RD2 A refusal reveals no more than the reader may see: existence oracles closed

Status: in progress on branch a3-rd2 (2026-12-01).

From the closing round of 2026-12-01, under the lead's delegation: RD1's follow-up, which the findings below each left for a later card. Like the open absorb cards, it merges when ready, not tied to the tag (`docs/tasks/lead-decisions.md`, the lead's answers of 2026-12-01, answer 6), and before card PC5's pilot run. Lane: plane. Week: W10. Effort: M. Read AGENTS.md, `docs/architecture.md` ("Read path", "Write path"), card RD1 and `packages/core/src/visible.ts`, ADR 0007 (the erased-id rule), ADR 0009 (decision D5), ADR 0027 (decisions 6 and 7) and ADR 0047 before starting.

Goal: Every refusal and every count core gives an actor about something that actor may not see answers as it would for an id the log never held, as RD1 made every read answer do, wherever the plane can say so without a schema change or a change to what a registered condition shows a model.

Why: Earlier reviews found answers that tell a non-reader whether an item exists by their shape, not by a canary, and pinned each as a known gap rather than fix it:
1. a write or a check under the id of an item the writer may not see is refused, while a never-held id is written (`docs/log/2026-11-28-e8-16-finding-write-id-oracle.md`);
2. explain answers another actor's read with 403 `explain_denied` and an unknown read id with 404 `not_found` (`docs/log/2026-11-28-e8-16-finding-explain-403-404.md`);
3. the read event's reason, which the HTTP API, the CLI, the TUI and the inspector show the reader, counts the projected items outside the reader's reach (`docs/log/2026-11-28-e8-16-finding-read-reason-counts.md`);
4. a write or a check under an erased or swept id is refused under `engram/write/erased` to anyone, telling a non-member the id was an offboarded person's (`docs/log/2026-11-28-e8-16-finding-erased-rule-id.md`, `docs/log/2026-11-28-e1-7-finding-swept-id-oracle.md`);
5. the retire event of a promotion's source names the successor's id ("superseded by <id>") to a member of the source scope who may not read the successor (`docs/log/2026-11-28-e9-16-finding-successor-in-retire-reason.md`);
6. core's shell check misses PowerShell's backtick escape inside a path word (`docs/log/2026-11-28-e8-17-finding-powershell-backtick.md`).
Card E8.16's leak suite counts the first four as characterised oracles (`research/results/h1-leakage.json`, `denied_and_missing`).

Sources: the findings above; card E8.16's suites (`packages/server/test/leakage.test.ts`, `packages/mcp/test/leakage.test.ts`); card E9.16's subject-export test (`packages/cli/test/subject-export.test.ts`); card E1.7's erasure-gap tests (`packages/core/test/unit/plane/erasure-gaps.test.ts`).

What already exists (checked on main at `4542d9a2`): RD1's disclosure rule in `packages/core/src/visible.ts` (`disclosedItem`, `disclosedReason`, `idShownTo`, ADR 0047's by-id rule); the opaque refusal of a write under a held id (`evaluateWrite`, finding N3 and RV7-R5: the reason "the item id is held by an item you cannot access" under `engram/write/membership`); `removedReason` in `packages/core/src/plane/write.ts`, which masks the reason of a write under an erased or swept id for a non-member but keeps `engram/write/erased`; `UnknownReadError` and `ExplainDeniedError` in `packages/core/src/actor.ts`, mapped to 404 and 403 by `packages/server/src/app.ts`; `formatReadReason` and `parseReadReason` in `packages/core/src/plane/read-reason.ts`; the shell checks in `packages/core/src/no-bypass.ts`.

Steps:

1. Tests first, each turning a pinned gap into a test that it is closed, mutation-checked: the leak suites' denied-and-missing comparisons (HTTP and MCP) expect no difference for explain, the read's counts, and a write under an erased id beyond the one a held id gets; core unit tests for each rule below; the subject-export test expects no successor id in the bundle; a no-bypass test for the backtick spelling.
2. Gap 4: a write or a check whose reason is masked for a non-member of the scope an offboarding took the id out of (`removedReason`) is refused under `engram/write/membership`, the rule a held id gets, so held, erased and swept ids answer alike to anyone who may not read their scope; a member keeps `engram/write/erased` and the named reason.
3. Gap 2: `Plane.explain` refuses another actor's read with the error and the message an unknown read id gets (`ExplainDeniedError` stays a subclass of `UnknownReadError` for core's own tests), and every surface answers both alike (404 `not_found` over HTTP, the same text over MCP and the pi extension).
4. Gap 3: what a reader is shown of a read event's reason (the event `Plane.read` and `Plane.readById` return, `visibleEvents`, the explain route's counts) never counts the projected items outside the reader's reach; the log keeps the count, for the operator's audit, dogfood and OpenTelemetry exports. `ReadCounts.out_of_reach` becomes optional; the TUI and the inspector print that it is not counted.
5. Gap 5: a retire reason that names a successor's id names it only to a viewer who may ask for that id by id (`idShownTo`, ADR 0047); anyone else is told of the promotion's class and target without the id. The bundle export follows, and its note no longer warns of it.
6. Gap 6: core's PowerShell reading strips backtick escapes in a path word before the path check.
7. Gap 1: decide, in a `decision` entry, what a write under a held id the writer may not see can answer while item ids are unique across scopes; re-pin what is left.
8. Rerun the leak suite's row and record its new sha256 if its `denied_and_missing` counts move; `make results-register`, `make results-page`.
9. Prove no registered byte moves: every MANIFEST row the change can reach, the invariants and the stateful model.

Files: docs/tasks/RD2.md, packages/core/src/plane/write.ts, packages/core/src/actor.ts, packages/core/src/plane/read.ts, packages/core/src/plane/read-reason.ts, packages/core/src/visible.ts, packages/core/src/portable.ts (the bundle note), packages/core/src/no-bypass.ts, packages/core/test/, packages/server/src/app.ts, packages/server/src/routes.ts, packages/server/src/contract.ts, packages/server/src/openapi.ts, packages/server/test/, packages/mcp/test/, packages/pi-extension/test/, packages/cli/test/, packages/cli/src/tui/screens/read.ts and its frame goldens, packages/view/src/view.ts, packages/ui/src/data.ts, packages/ui/src/App.tsx, packages/ui/test/, test/e2e/ (only if it pins the 403), sdk/ and packages/ui/src/api/ (generated by `make api`), docs/decisions/0007, 0009 and 0027 (dated amendments), docs/architecture.md, docs/tasks/backlog.md, research/results/h1-leakage.json, research/results/MANIFEST.md, docs/research/results.md, the results page, docs/log/

Depends on: RD1 (merged, #127), E8.16 (merged), E2.17 (merged), E9.16 (merged), E1.7 (merged), E8.17 (merged).

Decision: whether a write under a held id can answer as a never-held one (step 7); the rule id a non-member gets for an erased id; the explain error's status and message; the form of a read reason with the out-of-reach count withheld; what a retire reason says in place of the successor's id; whether the text read's count of items reached through a grant that does not admit them (ADR 0047: D5's accepted disclosure) is in scope.

Acceptance: `make test-one T=packages/server/test/leakage.test.ts`, `make test-one T=packages/mcp/test/leakage.test.ts`, `make test-one T=packages/cli/test/subject-export.test.ts`, the core unit tests named in the log entries, and `make test-invariants`

Risks: the read reason and the `filtered` count reach a model in the registered conditions only through the memory tag's `filtered` attribute, which this card does not change; a stored event's policy id changes for a non-member's write under an erased or swept id, which no registered run makes (no registered config offboards).

Must not move: any registered config, cassette, fixture expected output, or MANIFEST row other than `h1-leakage.json`; the log's bytes for any write by a member, any read and any retire event.

Out of scope: `packages/core/src/schema.ts` (rule 5); per-scope item ids or plane-minted ids (step 7's alternatives); the text read's count of grant-reached items the filter removes (ADR 0047, registered behaviour reaching the memory tag); the swept canary for the leak suite (E1.7's finding asks for it; a core test covers the rule instead).

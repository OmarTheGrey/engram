# GV31 Noninterference stated and tested: two logs that agree on what the asker may read answer the asker alike on every route

Card: `docs/tasks/GV31.md`. Base: `origin/post-dogfood` at 076340ecf. Not pushed.

## Plan (as worked)

1. Tests first: `packages/server/test/noninterference-kit.ts` (pairs of logs, A's ids and clock keyed by A's calls, every route's requests) and `packages/server/test/noninterference.test.ts` (report mode, the option, a planted leak, coverage). Committed alone and seen failing (da2645ba7: `Cannot find module '../src/disclosure.ts'`), then failing in report mode with an empty list (every `seq`, the audit head, the withhold leaks).
2. `packages/server/src/disclosure.ts`: the declared list, route by route, each field with its reason and what the option does (removed, redacted, nulled, kept, refused).
3. The option `responses.noninterference` of the opener (`engram serve --noninterference`), applied in `app.ts`; `EventView` as an OpenAPI component.
4. ADR 0047's amendment; log entries; AGENTS.md (and CLAUDE.md), the Makefile.

## What changed

- `packages/server/src/disclosure.ts` (new): 95 entries over the 85 routes (76 removed, 2 redacted, 1 nulled, 13 kept, 3 refused); `noninterferent`, `noninterferenceRefusal`, `disclosureLines`.
- `packages/server/src/app.ts`: under the option, the list applied to each answer, and a seq-addressed request refused (400) before the route runs. Without it, every answer is the route's.
- `packages/server/src/workspace.ts`: `ResponseOptions`, `responses` on `Workspace`, `workspaceOf` and `openWorkspace`.
- `packages/server/src/contract.ts`: `EventView` (MemoryEvent without seq) as a component; route schemas unchanged.
- `packages/core/src/plane/procedures.ts`, `packages/core/src/portable.ts`: two withhold leaks the property found (the procedure check named a withheld item's scope; the subject access report counted withheld items).
- CLI: `engram serve --noninterference`, `engram doctor --disclosure` (text and JSON); MCP: `engram_doctor`'s `disclosure`; the skill's loop; `memory_events` joins attestations by event id, so it works under the option.
- `make test-invariants` runs the property as the fourteenth (the twelfth and thirteenth are reserved for cards GV10 and GV7); `packages/server/vitest.config.ts` starts core's embedded Postgres.
- ADR 0047's amendment; `docs/decisions/README.md` and `consistency.md`; `packages/server/README.md`; the card's status line; log entries `docs/log/2026-12-14-gv31-*`.

## Acceptance and gates

See the results section below (filled in from each command's own exit code).

## The property failing without the option and holding with it

See the excerpt below.

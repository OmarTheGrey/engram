## Card

E8.7 Findings view for lints with resolve actions (retire, edit scope, add provenance): the inspector's findings view at `#/findings`, each resolve a governed write that records its event; a finding is open until a later event on its item answers it, a projection over the log.

## Plan

1. Restate the card (its v1 text named only `ui/`): a projection and a resolve call in core, two routes in the server, the view in the inspector (decision entry `docs/log/2026-12-03-e8-7-decision-card-restated.md`).
2. Core, `packages/core/src/plane/findings.ts`: `findingsOf` (lint events into findings, each open, answered by a later allowed write, update, promote, retire or evict of its item, or restated by a later finding of its lint on its item), `openFindings` and `listFindings` (the open findings whose lint event the viewer may see, the item only when the read filter returns it), `resolveFinding` (the item's next version for retire, edit scope or add provenance, written through `Plane.write`), `UnknownFindingError`.
3. Server: `POST /api/v1/findings`, `POST /api/v1/findings/resolve`, their contract shapes, a 404 for an unknown finding, leakage probes, `make api`.
4. `@engram/view`: grouping by lint and scope, the suggested action, the move's scope choices, reading the form. The inspector: `Findings.tsx`, a nav link, styles; keyboard reachable radios and buttons, labels, visible focus, the decision taking the focus.
5. A new fixture workspace (`fixtures/workspaces/findings/`: writes under a seed policy, lints under a stricter one) and its Playwright test.
6. ADR XXXX; backlog rows for CLI and TUI parity, a provenance-keeping retire, a move event's source scope, lint events in the leakage seed.

## Acceptance

Acceptance: `pnpm exec vitest run --config test/e2e/vitest.config.ts test/e2e/findings.e2e.test.ts` (after `make ui`), with `make test-one T=packages/core/test/unit/plane/findings.test.ts`, `make test-one T=packages/ui/test/findings.test.ts`, `make test-one T=packages/server/test/findings.test.ts` and `make api-check`

## Evidence

The fixture workspace's log after the e2e test's resolves (seq 4 to 6 the lint events, then sam's refused move and dana's three resolves; reasons cut):

```
{"seq":4,"op":"lint","decision":"allow","actor":"person:dana","item_id":"019a...0003","scope_to":"team:core","policy_id":"fixture.findings/lint/scope-class-mismatch"}
{"seq":5,"op":"lint","decision":"allow","actor":"person:dana","item_id":"019a...0002","scope_to":"team:core","policy_id":"fixture.findings/lint/duplicate"}
{"seq":6,"op":"lint","decision":"allow","actor":"person:dana","item_id":"019a...0004","scope_to":"person:dana","policy_id":"fixture.findings/lint/missing-provenance"}
{"seq":7,"op":"write","decision":"deny","actor":"person:sam","item_id":"019a...0003","scope_to":"person:sam","policy_id":"engram/write/move","reason":"a rewrite of 019a...0003 moves it from team:core to person:sam: only its owner person..."}
{"seq":8,"op":"write","decision":"allow","actor":"person:dana","item_id":"019a...0002","scope_to":"team:core","policy_id":"fixture.findings/write/team"}
{"seq":9,"op":"write","decision":"allow","actor":"person:dana","item_id":"019a...0003","scope_to":"person:dana","policy_id":"fixture.findings/write/person"}
{"seq":10,"op":"write","decision":"allow","actor":"person:dana","item_id":"019a...0004","scope_to":"person:dana","policy_id":"fixture.findings/write/person"}
open after: 0
```

The leakage row (`research/results/h1-leakage.json`, proof of concept): probes 3,164 to 3,228, leaks 0, HTTP comparisons 530 to 581, all new ones alike; sha256 12cee950d4b59ed28b87281bd15571fadb11e4bab9460018c9bd9e5b2c95f577.

## Log entry

- docs/log/2026-12-03-e8-7-decision-card-restated.md
- docs/log/2026-12-03-e8-7-change-findings-projection.md
- docs/log/2026-12-03-e8-7-change-findings-routes.md
- docs/log/2026-12-03-e8-7-change-findings-view.md
- docs/log/2026-12-03-e8-7-decision-resolved-derivation.md
- docs/log/2026-12-03-e8-7-decision-openness-over-whole-log.md
- docs/log/2026-12-03-e8-7-decision-retire-through-write.md
- docs/log/2026-12-03-e8-7-decision-core-builds-version.md
- docs/log/2026-12-03-e8-7-decision-unknown-finding-404.md
- docs/log/2026-12-03-e8-7-decision-actions-without-content.md
- docs/log/2026-12-03-e8-7-finding-tui-cli-parity.md
- docs/log/2026-12-03-e8-7-finding-move-event-scope.md
- docs/log/2026-12-03-e8-7-finding-leakage-seed-lints.md
- docs/log/2026-12-03-e8-7-failure-model-content-in-team.md
- docs/log/2026-12-03-e8-7-failure-projection-over-visible.md
- docs/log/2026-12-03-e8-7-failure-source-literal-type.md
- docs/log/2026-12-03-e8-7-measurement-leakage-row.md

## Checklist

- [x] acceptance command passes locally
- [ ] make test passes (not run on the shared machine; the orchestrator runs it; the whole core, server, ui and view projects pass)
- [x] tests required by docs/conventions/testing.md are included
- [x] docs/deps.md updated if a dependency was added (none added)
- [x] docs/absorbed.md and NOTICE updated if code or data was copied or ported (none)
- [x] AGENTS.md updated if a rule or command changed (the test-e2e line names the findings view)
- [x] ADR added if a choice another card could have made differently (ADR XXXX)
- [x] no em dashes in prose

🤖 Generated with [Claude Code](https://claude.com/claude-code)

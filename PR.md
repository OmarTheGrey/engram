## Card

E8.10 Diff view between two snapshots of a scope: the inspector's `#/diff`, where a viewer picks a scope it may read as a member and two points (a time or an event seq; by default its last visit, else a day before the server's clock, and now) and sees the items added, removed and changed between them, with counts and a field-level diff of each changed item.

## Plan

The card was restated in the first commit (`docs/log/2026-12-03-e8-10-decision-card-restated.md`): no route served a scope at an earlier point, so the diff is built in core with one route, as the round's addendum allows.

1. Core (`packages/core/src/diff.ts`, `replay.ts`): `snapshotsAt` folds the log once for both points with `itemsAt`'s projection rule; `scopeDiff` filters each side by the read filter at that point's time with today's actor and policy, and shows each version only as the timeline would show it now (`itemVisibleTo`, `disclosedItem`). Members of the scope only; one refusal for everyone else; no event.
2. Server: `POST /api/v1/diff` (operation `scopeDiff`), its contract shapes, a contract test and a leak-suite probe; `make api`.
3. `packages/view/src/diff.ts`: the form's points, the sections, the words of each cause, the field rows. `packages/ui/src/ScopeDiff.tsx`: the screen, a nav link, the item page's `TextDiff` for content.
4. The leakage row rerun with its MANIFEST row, register, results page and claims ledger; ADR XXXX; backlog rows for CLI and TUI parity and for removed content.

## Acceptance

Acceptance: `pnpm exec vitest run --config test/e2e/vitest.config.ts test/e2e/scope-diff.e2e.test.ts` (after `make ui`), `make test-one T=packages/core/test/unit/diff.test.ts`, `make test-one T=packages/server/test/diff.test.ts`, `make test-one T=packages/ui/test/scope-diff.test.ts`, and `make api-check`

## Evidence

The diff fixture (`fixtures/workspaces/diff/workload.json`), dana comparing team:core from 2026-11-01 to now, as `POST /diff` answers (contents shortened to the item's text):

```
from: { point: { at: 2026-11-01T00:00:00.000Z }, seq: 6, at: 2026-11-01T00:00:00.000Z, items: 4 }
to:   { point: { at: 2026-11-05T12:00:00.000Z }, seq: 11, at: 2026-11-05T12:00:00.000Z, items: 4 }
counts: { added: 2, removed: 2, changed: 1, unchanged: 1 }
added   ...0005  cause outside-validity  after "Incidents go to the ops-fire channel."
added   ...0009  cause absent            after "Sam owns the deploy checklist."
removed ...0003  cause not-active        withheld [before]
removed ...0004  cause outside-validity  withheld [before]
changed ...0001  fields [content, version]  "The release freeze starts on Friday." -> "The release freeze starts on Monday, after the security review."
```

The hack week note (valid only between the points), the held candidate and the other scopes' notes are in no entry and no count. As eve: `{"answered":false,"reason":"person:eve cannot diff team:core: the plane answers only for a scope its asker may read as a member"}`. No event is appended by either.

On card E8.11's 20,000-event log: `POST /diff` from seq -1, 200 items added, in 47 ms; the screen's compare listing 200 rows in 107 ms (`test/e2e/scope-diff.e2e.test.ts`, printed by the test).

The leakage row (`research/results/h1-leakage.json`): 3,164 to 3,228 probes, 0 leaks, suite passed; sha256 `51787ffea373f376f9a0b0dfba95d6c935595c623dc64c5f87700120898885fd`, MANIFEST commit `51416976`.

Mutants killed: the time point folding by the event's own ts (2 replay tests), no withholding (3 unit tests, and the property), no `disclosedItem` (the grants test), no member check (2 unit tests), sides judged at now (5 unit tests), no erased cause (the erasure test), sides ignoring the read filter (4 Playwright tests).

Review fix pass (findings E8.10-1 to E8.10-9): each side's seq, clock and time cut now come only from events the viewer sees, so the first side above names dana's seq 6, not eve's seq 7; a from after to is 400; the property's oracle is independent of `snapshotsAt` and its histories draw backdated clocks and moves; only a comparison up to now is kept as a visit; `#/diff` reads no lanes; provenance is written whole; the point controls have distinct names; storage that throws keeps nothing. The leakage row reran byte for byte (sha256 unchanged). Each fix has a test that fails without it (mutants listed in `docs/log/2026-12-03-e8-10-change-fix-*`).

## Log entry

- docs/log/2026-12-03-e8-10-decision-card-restated.md
- docs/log/2026-12-03-e8-10-change-core-scope-diff.md
- docs/log/2026-12-03-e8-10-change-diff-route.md
- docs/log/2026-12-03-e8-10-change-diff-screen.md
- docs/log/2026-12-03-e8-10-decision-members-only.md
- docs/log/2026-12-03-e8-10-decision-rights-now.md
- docs/log/2026-12-03-e8-10-decision-points.md
- docs/log/2026-12-03-e8-10-decision-versions-as-the-timeline.md
- docs/log/2026-12-03-e8-10-decision-no-event.md
- docs/log/2026-12-03-e8-10-decision-last-visit.md
- docs/log/2026-12-03-e8-10-measurement-leakage-row.md
- docs/log/2026-12-03-e8-10-finding-long-log.md
- docs/log/2026-12-03-e8-10-finding-cli-tui-parity.md
- docs/log/2026-12-03-e8-10-failure-label-strict-mode.md
- docs/log/2026-12-03-e8-10-failure-property-coverage.md
- docs/log/2026-12-03-e8-10-failure-api-check-order.md
- docs/log/2026-12-03-e8-10-failure-test-counts.md
- docs/log/2026-12-03-e8-10-change-fix-visible-clock.md
- docs/log/2026-12-03-e8-10-change-fix-property-oracle.md
- docs/log/2026-12-03-e8-10-change-fix-screen.md
- docs/log/2026-12-03-e8-10-change-fix-adr-wording.md
- docs/log/2026-12-03-e8-10-decision-points-visible.md (supersedes decision-points)
- docs/log/2026-12-03-e8-10-decision-reversed-refused.md
- docs/log/2026-12-03-e8-10-decision-no-lanes-on-diff.md
- docs/log/2026-12-03-e8-10-decision-removed-content-closed.md
- docs/log/2026-12-03-e8-10-measurement-leakage-row-fix-pass.md
- docs/log/2026-12-03-e8-10-failure-mutation-reverted-fix.md

## Checklist

- [x] acceptance command passes locally
- [ ] make test passes (left to the orchestrator; every project this card touches was run whole)
- [x] tests required by docs/conventions/testing.md are included
- [x] docs/deps.md updated if a dependency was added (none added)
- [x] docs/absorbed.md and NOTICE updated if code or data was copied or ported (none)
- [x] AGENTS.md updated if a rule or command changed (the make test-e2e line, with CLAUDE.md)
- [x] ADR added if a choice another card could have made differently (ADR XXXX)
- [x] no em dashes in prose

🤖 Generated with [Claude Code](https://claude.com/claude-code)

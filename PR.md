## Card

E9.6 Procedures screens: a candidate queue of procedural memories (Distill) with their validation records; admitting one from the inspector presents its recorded replay to `Plane.promote`, so the promotion gate decides and the decision is one promote event with its reason and rule. Card file restated in the first commit (`docs/tasks/E9.6.md`, `docs/log/2026-12-03-e9-6-decision-restated-card.md`).

## Plan

1. Core (`packages/core/src/plane/procedures.ts`, pure over the log, no event): `procedureQueue` lists every procedural item in a scope the actor may read as a member (the read matrix, as `Plane.approvals`), with its admission and drift events as `visibleEvents` shows them, each with the counts and replay sha256 its reason records (`recordInReason`, beside `recordText` in `policy/promotion.ts`), its induction (distill ref sessions and their tasks), the safety scan's verdict (card D5), the drift settings and last drift event (card D4), and its latest approval request (card E2.19). A procedure's text goes to a user-sourced member of its scope only. `checkProcedure` counts a presented replay and gives the promotion gate's decision with nothing stored.
2. Server: `POST /procedures`, `POST /procedures/check`, `POST /procedures/admit` (Plane.promote with the replay; refused with 403 `unverified_actor` under `--insecure-loopback`, ADR 0046 decision 7 as amended here); `make api`.
3. View logic in `packages/view/src/procedures.ts`; the screens in `packages/ui/src/Procedures.tsx` (queue at `#/procedures`, a procedure's page at `#/procedures/<id>` with its SKILL.md, sessions, events and the admission by a replay file); a nav link in `App.tsx`.
4. Fixture `fixtures/workspaces/procedures/` written from card D3's run (D2's candidates, D3's replays, zero new calls) by `packages/runner/scripts/procedures-workspace.ts`, in `make fixtures`, checked byte for byte by a runner test.
5. Tests: core unit, server routes, UI below the browser, the runner's byte check, and the Playwright test.
6. `h1-leakage` rerun with the three routes' probes; MANIFEST, register, results page.

## Acceptance

Acceptance: `make ui && pnpm exec vitest run --config test/e2e/vitest.config.ts test/e2e/procedures.e2e.test.ts && make api-check && make test-one T=packages/server/test/procedures.test.ts`

## Evidence

EVIDENCE

## Log entry

- docs/log/2026-12-03-e9-6-decision-restated-card.md
- docs/log/2026-12-03-e9-6-change-procedure-queue-in-core.md
- docs/log/2026-12-03-e9-6-change-procedure-routes.md
- docs/log/2026-12-03-e9-6-change-procedures-screens.md
- docs/log/2026-12-03-e9-6-change-fixture-workspace.md
- docs/log/2026-12-03-e9-6-decision-replay-from-a-file.md
- docs/log/2026-12-03-e9-6-decision-verified-presenter.md
- docs/log/2026-12-03-e9-6-decision-procedure-text-disclosure.md
- docs/log/2026-12-03-e9-6-decision-review-and-reject.md
- docs/log/2026-12-03-e9-6-decision-core-functions-not-plane-methods.md
- docs/log/2026-12-03-e9-6-finding-no-session-index-for-serve.md
- docs/log/2026-12-03-e9-6-finding-ask-names-no-replay.md
- docs/log/2026-12-03-e9-6-failure-expected-counts-guessed.md
- docs/log/2026-12-03-e9-6-failure-poll-outside-a-test.md
- docs/log/2026-12-03-e9-6-measurement-leakage-row.md

## Checklist

- [x] acceptance command passes locally
- [ ] make test passes (left to the orchestrator's serial run; every changed package's whole vitest project passes)
- [x] tests required by docs/conventions/testing.md are included
- [x] docs/deps.md updated if a dependency was added (none added)
- [x] docs/absorbed.md and NOTICE updated if code or data was copied or ported (none)
- [x] AGENTS.md updated if a rule or command changed (`make fixtures` writes the procedures workspace; CLAUDE.md the same)
- [x] ADR added if a choice another card could have made differently (a dated amendment to ADR 0046, proposed)
- [x] no em dashes in prose

🤖 Generated with [Claude Code](https://claude.com/claude-code)

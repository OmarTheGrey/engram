# README The repository's README rewritten: what Engram is, its features as the code has them, how to get in, screenshots and a short video of the terminal interface

Status: done on branch a3-readme, awaiting review. Paths: `README.md`, `packages/cli/scripts/tui-video.ts`, `packages/cli/scripts/tui-screens.ts` (its session driver exported), `packages/cli/test/tui/video.test.ts`, `docs/design/tui-video.svg`, `packages/cli/src/tui/validate.ts` and `packages/cli/test/tui/validate-policy.test.ts` (finding README-1: the TUI refused every policy test and policy diff, fixed here so the recording can run one), `Makefile`, `AGENTS.md`, `CLAUDE.md`, `docs/log/2026-12-02-readme-*.md`. The video is an animated SVG (decision entry `animated-svg`).

From the closing round of 2026-12-02 (the orchestrating session, under the lead's delegation of 2026-11-28). Lane: product. Effort: M. Read AGENTS.md (it calls README.md "what the project is and how to get in"), `docs/design/tui.md`, `docs/design/screens/index.md`, `docs/architecture.md`, ADR 0054, `docs/research/claims.md` and `docs/research/results.md` before starting.

Goal: README.md says what Engram is in two sentences, names its three products and its harnesses, lists its features grouped as the code is, each true of main and worded no higher than the claims ledger's tier, shows how to install it and run a first loop that works offline, shows the terminal interface in screenshots and a short reproducible video, and links the documents a reader goes to next.

Why: The README of 2026-11-26 is a status report (dated status, the absorb plan's table, the research programme's tables) more than a way in, and it is stale: since then the second absorb plan and the closing round merged erasure with a signed receipt, the operator key, approvals, consent, policy tests, the audit report and more, none of which it names. A reader cannot see the terminal interface move. The claims ledger (card PC4) now bounds every sentence the README makes, so the rewrite is also the place to check each one against its tier.

Steps:

1. This card file.
2. A recording of the terminal interface: the real TUI driven through its FakeTerminal, as `make tui-screens` drives it, on a scratch workspace seeded from `fixtures/workspaces/inspector`, with the clock and ids fixed, through Home, a read with its explanation, the item page, the palette, a policy test, log verify, and quit with the session's commands. A script (`packages/cli/scripts/tui-video.ts`) and a make target (`make tui-video`) write it under `docs/design/`, byte-stable, in a format GitHub shows inline in a README. Its line in AGENTS.md and CLAUDE.md.
3. A test that the recording is current and byte-stable, in the cli package's suite.
4. README.md rewritten: the two-sentence statement, the three products, the harnesses, the feature list (write gate and read filter; presets and policy as code with test suites; the hash-chained log with signed checkpoints; explain and who-can-read; Twin's person and role scopes, grants, consent, export, offboarding with crypto-shredding and the signed erasure receipt; the operator key and rotation; approvals; content guards and the injection screen; lints; Distill's induction and replay validation; the four stores; the surfaces; OpenTelemetry export), each checked against the code; getting started (Node 24, pnpm install, uv sync, make test, engram doctor, a three-command first loop run offline on a temporary folder, engram tui); the screenshots from `docs/design/screens/`; the video; where results stand (no pilot has run; the first live run is 15 December 2026), linking the results register and the claims ledger; links to AGENTS.md, the architecture, the roadmap, the ADRs, the pre-registration, the inspector, the licence and NOTICE.
5. Log entries: a `change` per deliverable, a `decision` per choice below, a `failure` per failure met, a `finding` for each feature claim that could not be verified.

Files: README.md, packages/cli/scripts/tui-video.ts (new), packages/cli/scripts/tui-screens.ts (only to share its session driver), packages/cli/test/tui/video.test.ts (new), packages/cli/src/tui/validate.ts and packages/cli/test/tui/validate-policy.test.ts (added on the way, finding README-1), docs/design/tui-video.svg (new, generated), Makefile, AGENTS.md, CLAUDE.md, docs/tasks/README.md, docs/log/

Depends on: TUI-W (#215, merged), whose Home and palette the recording drives.

Decision: the video's format (an animated GIF, a video file linked from docs, or an animated SVG) and how it is rendered without a new dependency if one can be avoided; what the README keeps of the 2026-11-26 version (the dated status, the absorb plan's table and the research programme's tables) and where it points instead.

Acceptance: `make tui-video` twice in a row leaves `docs/design/tui-video.svg` unchanged; `make test-one T=packages/cli/test/tui/video.test.ts`; `make lint`; `make lint-docs` (it greps README.md for phrasings above their evidence tier); the first loop in the README run as written on a temporary folder with `ENGRAM_OFFLINE=1`.

Must not move: any MANIFEST row, fixture expected output or cassette; the frames under `docs/design/screens/` (the recording reuses the screenshot script's driver, and `packages/cli/test/tui/screens.test.ts` must pass unchanged); any registered preset, condition or config.

Out of scope: regenerating the screenshots; the claims ledger's config (its "claimed in" lists are the ledger card's); the package READMEs; a hosted video; any change to the TUI itself.

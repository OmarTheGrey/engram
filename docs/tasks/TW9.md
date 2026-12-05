# TW9 The interview: a twin from the person's own answers

Status: not started. Paths: packages/core/src/twin/interview.ts (new), packages/core/src/index.ts, packages/cli/src/registry.ts, packages/cli/src/twin.ts (new) or packages/cli/src/commands.ts, packages/cli/test/twin-interview.test.ts (new), packages/pi-package/src/interview.ts (new), packages/pi-package/src/extension.ts, packages/pi-package/prompts/twin-interview.md (new), packages/pi-package/test/, packages/mcp/src/skill.ts, packages/mcp/test/, docs/absorbed.md, NOTICE, docs/decisions/0021-twin-scopes-and-grants.md (an amendment), docs/decisions/consistency.md, docs/tasks/backlog.md, docs/log/2026-12-*-tw9-*.md.

From `docs/tasks/twin-plan.md`, pull request 11 of 42 (ADR 0063, decisions 4 and 12: the person's own words typed to a user-sourced surface are `user`, and what a role needs is stated by the person; ADR 0021's promise of an interview template; `docs/research/twin/02-litreview.md`, a1, a2 and TW-LR-1; `docs/research/twin/03-open-source.md`, "Employee001"). Lane: product. Wave: 1. Effort: M. Read AGENTS.md, the plan's entry for this card and ADR 0063 before starting, then `docs/conventions/absorption.md`, `docs/conventions/testing.md`, ADR 0021, ADR 0049, ADR 0033 (where pi is reached) and card TW6.

Goal: A fixed, short work interview (who you are here, what you know, what you are working on, who you work with, how you decide, how you like to work, what you will not do, what people ask you and your usual answer), one question at a time. In the terminal (`engram twin interview`, no model) each typed answer is a user-sourced candidate fact for a facet; in pi the person's typed answers are written verbatim as the person's; over MCP a prompt runs it and the answers land as the twin's guesses for the person to confirm. Follow-up questions by a model are the harness's, and what a model writes is `model`.

Why: ADR 0021 says "Twin bootstrapping from an interview is a prompt template in the pi package"; `packages/pi-package/prompts/` holds only `engram.md` (consistency finding F13; backlog row "The Twin interview template", `docs/tasks/backlog.md` line 390). Note `2411.10109-generative-agents-1000.md`: "GSS normalized accuracy: interview 0.83, survey 0.82, survey-plus-interview 0.86; demographic 0.74; persona 0.71". Note `repo-employee001.md`: an "Interview me" of "one question under 30 words at a time over six topics, one being 'the questions people ask them most, with their usual answer'".

What pi allows, as the code stands:

- The extension writes nothing user-sourced today: the agent's tools write as `{ ...actor, source: "model" }` (`packages/pi-extension/src/extension.ts` line 255), and recall reads the person's typed prompt in `before_agent_start` (`event.prompt`, `messageType === "user"`, line 551). A prompt template is text the model reads; if the model then relays the answers through `memory_write`, they are `model`. So "in pi the extension writes the person's typed answers verbatim" needs code, not only a template.
- pi-coding-agent 1.3.0 gives an extension what that needs: `pi.registerCommand` and `ctx.ui.input(title)`, a dialog the person answers and the model does not see or fill, and an `input` event whose `source` is `interactive`, `rpc` or `extension` (`dist/core/extensions/types.d.ts`, `InputEvent`, `ExtensionUIContext`). Only an answer the person typed into the dialog, or `interactive` input, is written as `user`.
- That code goes in `packages/pi-package/src/` (a command registered by the package's extension, `packages/pi-package/src/extension.ts`), not in `packages/pi-extension/src/extension.ts`: the runner imports `@engram/pi-extension` for the registered conditions (`packages/runner/src/conditions.ts`), and that path must not move. The plan names `packages/pi-package/prompts/` alone; the template stays (it introduces the interview and names the command), and the writing is the command's.
- Over MCP, prompts come from the registry in `packages/mcp/src/resources.ts`, supplied by `packages/mcp/src/skill.ts` (card E8.19); answers there pass through the model, so they are written with `memory_write` as `model`, the twin's guesses, which card TW8's confirm makes the person's.
- In the terminal, the CLI is user-sourced. Under the twin profile a user write in the person scope lands active (`requires_review: false`, `packages/pi-package/profiles/twin.yaml` line 40), so the command writes each answer with status `candidate` itself, and the owner accepts it (ADR 0049).

Steps:

1. Acceptance test first, `packages/cli/test/twin-interview.test.ts`: `engram twin interview` driven by a scripted stdin on a scratch workspace under the twin profile: one question at a time, each answer a `user`-sourced candidate in the person scope with the facet record of card TW6, an empty answer skipped, quitting midway keeps what was answered; no model is reached (the CLI has no model, AGENTS.md rule 4). See it fail first.
2. `packages/core/src/twin/interview.ts`: the script as data: each question, its facet, its key, a word limit; pure, no I/O.
3. The CLI command, through the generated client like every command (in process or `--server`).
4. pi: the package's command asking each question with `ctx.ui.input` and writing each typed answer as the person, and `packages/pi-package/prompts/twin-interview.md` naming it; a pi-package test with a scripted UI.
5. MCP: a prompt in the skill's registry that runs the same script, its answers written as `model`, with a line telling the person to confirm them (card TW8).
6. The absorption row, the ADR 0021 amendment that the promise is kept and where, the consistency finding F13 and the backlog row closed; log entries.

Absorbs (mode per ADR 0037; reread the licence at the commit taken from):

- Employee001 (github.com/dolevhayut/Employee001), MIT, at `afe39b3f` per note `repo-employee001.md`: the loop's shape from `src/lib/self-interview.ts` (one short question at a time over a fixed topic list, including the usual questions and their answers), port of the shape; the questions are written here.

Files: packages/core/src/twin/interview.ts (new), packages/core/src/index.ts, packages/cli/src/registry.ts, packages/cli/src/twin.ts (new) or commands.ts, packages/cli/test/twin-interview.test.ts (new) and the help and TUI goldens a new command moves, packages/pi-package/src/interview.ts (new), packages/pi-package/src/extension.ts, packages/pi-package/prompts/twin-interview.md (new), packages/pi-package/test/, packages/mcp/src/skill.ts, packages/mcp/test/, docs/absorbed.md, NOTICE, docs/decisions/0021-twin-scopes-and-grants.md, docs/decisions/consistency.md, docs/tasks/backlog.md, docs/log/.

Depends on: TW6 (the facet record). Card TW8 for the MCP path's confirmation, which may land after: until then the MCP answers stay the twin's guesses.

Decision: an ADR 0021 amendment recording where the interview lives (the CLI command, the pi package's command and template, the MCP prompt) and that a template alone does not keep the promise, since a model relaying answers writes `model`.

Acceptance: `make test-one T=packages/cli/test/twin-interview.test.ts`: each typed answer is one `user`-sourced candidate fact of its facet, written through the plane, with no model reached.

Risks: A person may paste text that is not theirs into an answer; the gate's guards and consent apply as to any user write, and the plan records the limit (ADR 0063 decision 4). A dialog answer in pi is `user` only while the extension's command, not the model, asks; the test pins that no tool call can supply it.

Guard: `packages/pi-extension`, `packages/tag` and condition C7's four tools are untouched, so the runner's registered path does not move; `Plane.write` and `Plane.read` are called, not changed. The unregistered row `h1-leakage` moves if its parity suites probe the new command or prompt (`research/configs/leakage.json`: `packages/cli/test/parity.test.ts`, `packages/mcp/test/leakage.test.ts`); the card checks, and reruns it once with a `measurement` entry if so. No other MANIFEST row, preset, condition, config, fault set, fixture or cassette moves. No policy option. No `schema_version` bump. `packages/pi-package/profiles/twin.yaml` is not changed.

Out of scope: follow-up questions by a model (the harness's); the handover interview (card TW27); extraction from transcripts (card TW25).

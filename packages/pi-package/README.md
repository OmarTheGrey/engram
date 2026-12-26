# @engram/pi-package

Engram as a pi package: what a pi user installs to get governed memory. It wires a workspace (a log, a policy and a store) to the extension of `packages/pi-extension`, and ships the `engram` skill, the `/engram` prompt template and the profile policies (card PX3). Back to the [root README](../../README.md).

## Rules

- **It only wires.** Every tool and every gate is the extension's; every decision is core's. This package opens the workspace through the same opener the CLI and the server use (`openWorkspace` from `@engram/server`).
- **A pi package takes no flags**, so the settings the CLI takes as flags are environment variables here, and every default keeps the store inside the project.
- **The log and pi's settings are guarded like a store root**: the extension refuses any tool or shell command that touches the SQLite log (with its `-wal`, `-shm` and `-journal` files), the project's `.pi/` folder or pi's agent folder (card RV5).

## What is in it

| path | what |
|---|---|
| `package.json` (`"pi"` key) | the manifest pi reads: the extension, the skills folder and the prompt templates |
| `src/extension.ts` | the default export pi loads: opens the workspace, builds the protected paths, loads the Engram extension, closes the log on `session_shutdown` |
| `src/config.ts` | `packageConfig`: reads `ENGRAM_ROOT` (default `.engram/memory` in the project), `ENGRAM_STORE` (default files), `ENGRAM_POLICY` (a preset name or a YAML file), `ENGRAM_OWNER` (default your login name), `ENGRAM_AS` (default `person:<owner>`), `ENGRAM_MEMBER` (comma-separated scopes), `ENGRAM_TWIN_ANSWER` (on or off, default off: card TW17's responder tools), and `ENGRAM_GUARD` (off, on, or a deadline in milliseconds) with `ENGRAM_GUARD_K` (a cap, 1 to 100), card GV35's guard before each prompt; `sessionGuard` resolves them against `profiles/session.json`; the workspace opener reads `ENGRAM_DB_URL` for the log, whose default is `<home>/.engram/engram.db`, as for the CLI |
| `skills/engram/SKILL.md` | the `engram` skill: how the agent should use the memory tools, and never a store's files or CLI |
| `prompts/engram.md` | the `/engram explain \| lint \| simulate \| policy` prompt template |
| `src/interview.ts` | card TW9: `/engram-interview`, the person's own twin interview, a command (never a tool) that asks each question in pi's input box and writes each typed answer verbatim as the person's fact, source user, through the workspace's plane, every decision mirrored into the session |
| `src/voice.ts` | card TW19: `/engram-voice [show\|lock\|unlock\|seen\|confirm]`, the person's own voice acts, a command (never a tool), each as the person through the workspace's plane, every decision mirrored |
| `prompts/twin-voice.md`, `prompts/twin-draft.md` | card TW19: the learner and the drafting prompt, core's text word for word (`VOICE_LEARN_INSTRUCTIONS`, `VOICE_DRAFT_SYSTEM`); the extension's voice tools they call are on only under `ENGRAM_VOICE=on` |
| `prompts/twin-answer.md` | card TW17: the `/twin-answer <read-id> <question>` template, the pi extension's `prompts/twin-answer.md` byte for byte: read the ask's evidence with `twin_answer_evidence`, compose in a disclosed third person citing every claim, never predict, answer only when addressed, then submit with `twin_answer` and give exactly the labelled text it returns; it needs `ENGRAM_TWIN_ANSWER=on` |
| `prompts/twin-interview.md` | card TW9: the `/twin-interview` template, which introduces the interview, names `/engram-interview` and tells the model not to write the answers itself (what it writes is the twin's guess) |
| `profiles/knowledge.yaml` | the Govern profile (card E9.1): provenance required for org, validity required, the conflict lint on, review for promotion |
| `profiles/session.json` | card GV35: what a session turns on under each profile, by policy id; the Govern profile (`profile.knowledge`) guards the recall before each prompt with a 50 ms deadline (`Plane.guard` in place of `Plane.read`, on the plane's text index, so a question in your own words finds what it asks about; a cut gives less or nothing, never a read in its place). `ENGRAM_GUARD=off` turns it off, `on` or a number turns it on under any policy. The key is the policy's `id`: a team that copies `knowledge.yaml` and gives it an id of its own keeps every decision but loses this guard without a word, so it sets `ENGRAM_GUARD=on` (or keeps the id). A guard its deadline cut shows a notice in pi |
| `profiles/twin.yaml` | the Twin profile (card E9.2, ADR [0021](../../docs/decisions/0021-twin-scopes-and-grants.md)): person and role scopes, no default grants (nothing in a person scope is readable by another principal until its owner grants it), and the offboarding rule set card E9.7 applies; used by the twin dogfood ([`docs/dogfood.md`](../../docs/dogfood.md)) |

## Use

Install pi first, at the version this repository pins: `npm i -g @earendil-works/pi-coding-agent@1.3.0`. This repository loads the package for itself through [`.pi/settings.json`](../../.pi/settings.json), so running `pi` in a clone (after `pnpm install`) gives the session the Engram tools. Elsewhere, add the package path to a pi settings file's `packages` list and set the environment, for example:

```sh
ENGRAM_ROOT=~/notes/memory ENGRAM_OWNER=alice ENGRAM_POLICY=<clone>/packages/pi-package/profiles/twin.yaml pi
```

## Test

```sh
pnpm --filter pi-package exec vitest run
```

`test/install.test.ts` is the acceptance test of card PX3: `pi install` of this package into a fresh project, then pi in RPC mode lists the Engram commands and tools, offline, with a temporary agent folder, home and log. `test/unit/` covers the configuration (`config.test.ts`) and the skill and prompt template (`templates.test.ts`).

## What is next

- Distill's procedures: card D2 induces them as SKILL.md files, the format this package's skills folder already uses, and card D3 admits one only after replay validation (both merged on 2026-11-22). Installing an admitted procedure into a session is not built; card D4 retires one on drift, and the inspector's Procedures screens (card E9.6) list and admit candidates.
- The Knowledge profile's dogfood, which Gate D asks for beside the twin's, waits on a card not yet written (`docs/roadmap.md`, Gate D).

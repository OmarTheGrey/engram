# TMPLEAK Session runs leave no folders behind in the system temp folder

Status: done, merged in #201 (`b499f426`, 2026-12-01); built on branch a3-tmp-leak. The orchestrator's decisions of 2026-12-01 added `engram-b5-*` to `make clean-temp` and its acceptance of attacks.test.ts's marker files in `engram-s05-*` folders, and made attacks.test.ts remove its own folders after each test; the review of 2026-12-01 (findings TMPLEAK-1 to 3) added per-folder error handling and a link test. Paths: `packages/runner/src/conditions.ts` (`sessionModelRuntime`), `packages/runner/src/replay-validate.ts`, `packages/pi-extension/test/harness.ts`, `packages/runner/test/temp-leak.test.ts`, `packages/pi-extension/test/temp-leak.test.ts`, `scripts/clean-temp.ts`, `scripts/test/clean-temp.test.ts`, `packages/pi-extension/test/attacks.test.ts`, `Makefile` (`clean-temp`), AGENTS.md, CLAUDE.md, `docs/tasks/backlog.md`.

From card X23's finding of 2026-12-01 (`docs/log/2026-12-01-x23-finding-pi-agent-dir-leak.md`) and its backlog row "pi's agent folder left in the temporary folder". Lane: runner. Week: W9 (30 November to 6 December). Effort: S. Read AGENTS.md, `docs/conventions/testing.md` and card X23's finding before starting.

Goal: No session run, probe or test harness leaves a folder behind in the system's temporary folder, and `make clean-temp` removes the folders earlier runs left, refusing any folder that holds more than pi's empty stores.

Why: `conditionSession` (`packages/runner/src/conditions.ts`) and `replaySession` (`packages/runner/src/replay-validate.ts`) give pi's model runtime an agent folder inside the session's temporary cwd. pi keeps its credentials (`auth.json`) and its model catalogue (`models-store.json`) there, and writes them again after the run has removed the cwd, so `engram-rn1-*` (GateMem's probe), `engram-b4-*` (MEM-INV-Bench's), `engram-d3-*` (D3's replay validation) and `engram-b5-*` (LongMemEval's) folders accumulate. The pi-extension test harness (`packages/pi-extension/test/harness.ts`) does the same and never removes its `engram-s05-*` cwd at all. Over a hundred thousand such folders sat on the lead's machine on 2026-12-01, each holding two empty pi stores, no memory and no key; the count per prefix, and how it was taken, is in `docs/log/2026-12-01-tmpleak-finding-leftover-count.md`.

Sources: card X23's finding (above); backlog row "pi's agent folder left in the temporary folder"; pi-coding-agent 1.3.0's `ModelRuntime.create` (`dist/core/model-runtime.js`), which keeps both stores in memory when given a credential store and `modelsPath: null`.

Steps:

1. Tests first (`packages/runner/test/temp-leak.test.ts`, `packages/pi-extension/test/temp-leak.test.ts`): each runs with `TMPDIR`, `TEMP` and `TMP` pointed at a fresh folder of its own, runs a session from committed cassettes or a scripted model, offline, and asserts the folder holds nothing afterwards: GateMem's probe (card RN1's example config), MEM-INV-Bench's (card B4's), D3's replay validation (one candidate of its fixture), LongMemEval's (card B6's fixture) and the pi-extension harness. A condition session's cwd is empty after it is built, run and disposed. Mutation-check the key test.
2. Fix: pi's model runtime keeps its credentials and catalogue in memory in every session the runner and the harness build, so pi writes nothing to disk for them; the harness removes every cwd it made when its test file ends.
3. `make clean-temp`: deletes only folders in the OS temporary folder whose names start with `engram-rn1-`, `engram-b4-`, `engram-d3-`, `engram-b5-` or `engram-s05-`, that nothing in was modified within the last hour, and that hold nothing but pi's empty stores (`.pi-agent`, `auth.json` and `models-store.json` each empty or `{}`, their empty lock folders) and, in an `engram-s05-*` folder, attacks.test.ts's `control.txt` and `ran<N>.txt` at its top by exact name. It refuses, lists and keeps any other such folder (exit 1), keeps and lists with its error code a folder it cannot read or remove (exit 3), skips and counts a folder removed while it runs, never follows a link, and removes the clean folders whatever else it keeps. `engram-b5-` and the marker files are the orchestrator's decisions of 2026-12-01. Tested on a fake temporary root; never run by the card against the real one.
4. Rerun `h4-request-identity` and one GateMem row that reaches the probe, one at a time, and show their sha256s unchanged.
5. AGENTS.md and CLAUDE.md name `make clean-temp`, identically.
6. A `change` entry; a `decision` per choice; supersede the backlog row.

Files: packages/runner/src/conditions.ts, packages/runner/src/replay-validate.ts, packages/runner/test/temp-leak.test.ts (new), packages/pi-extension/test/harness.ts, packages/pi-extension/test/temp-leak.test.ts (new), packages/pi-extension/test/attacks.test.ts, scripts/clean-temp.ts (new), scripts/test/clean-temp.test.ts (new), Makefile, AGENTS.md, CLAUDE.md, docs/tasks/backlog.md (the row "pi's agent folder left in the temporary folder"), docs/log/

Depends on: card X23 merged (#197).

Decision: how pi is kept from writing after the cwd is removed (its own temporary folder removed after dispose, a path removed last, or no file stores at all); what `make clean-temp` counts as pi's empty stores.

Acceptance: `ENGRAM_OFFLINE=1 make test-one T=packages/runner/test/temp-leak.test.ts`, `ENGRAM_OFFLINE=1 make test-one T=packages/pi-extension/test/temp-leak.test.ts` and `ENGRAM_OFFLINE=1 make test-one T=scripts/test/clean-temp.test.ts`, then `make test-repro` rows `h4-request-identity` and one GateMem row, unchanged

Must not move: a cache key, a cassette, a registered config, a MANIFEST row. The cwd appears as `{cwd}` in every request, and the agent folder's path is kept as it is, so no request changes.

Out of scope: running `make clean-temp` against the lead's real temporary folder (the lead runs it); temporary folders with other prefixes, such as the two `engram-runner-letta-*` Letta stores of 2026-11-02 (a finding and a backlog row: the runner closes its Letta stores, the folders hold store content, and `make clean-temp` does not touch them); pi's own default agent folder in the user's home.

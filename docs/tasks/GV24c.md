# GV24c The Govern console's operator pages: the log's storage, the guard's configuration, keys, stores and doctor

Status: not started. Paths: packages/server/src/routes.ts, packages/server/src/contract.ts, packages/server/src/disclosure.ts, packages/server/src/operator.ts (new), packages/server/test/operator-status.test.ts (new), packages/server/test/leakage.test.ts, packages/server/test/noninterference-kit.ts, packages/mcp/src/agent/tools.ts, packages/mcp/skill/engram/references/loops.md, packages/ui/src/ (new pages), packages/view/src/govern.ts, test/e2e/operator.e2e.test.ts (new), sdk/ and packages/ui/src/api/ (by `make api` only), docs/log/.

Written on 2026-12-25 by card GV24's builder, on the lead's words of that day ("make sure the govern console is a comprehensive web app with proper non slop design and professional styling and has everything gover ndoes or oversees accessible and has many dashboards to clarify operations and provide observability as much as possible"), as the third part of that card's split. Lane: ops. Phase: 5. Effort: L.

Goal: one new route, `POST /operator/status`, the operator's as the guard's statistics are (in process, under the waiver, and with credentials only to `--stats-reader` actors; refused under `responses.noninterference`), answering what today only a command on the machine says, and the console's pages over it.

What it answers, never content, a key, a path outside the workspace, an actor's acts or an item:

- the log: its backend, chain head, every checkpoint with its size, time and signature, the segments sealed and what they hold by count, the reads rolled up, the snapshot used at open and its age (cards GV18 and GV19);
- the guard: the durability mode and batch settings with the batches' counts (card GV6), the text index or the pipeline in use (card GV5), the snapshot bounds (card GV4);
- keys: each API key's id, actor, source, expiry and state; whether an operator key is named and its id; never a key;
- stores and adapters: the kind, whether it answers, the background adoption's state;
- doctor's checks, each with its state and remedy.

Pages: Log storage (growth of the whole log, checkpoint age, rollups and segments), Guard configuration (with what an external retriever proposed and was admitted, from the guards' own events, card GV40), Keys, Stores and health. The Overview gains the checkpoint's age and doctor's failures.

MCP (plan rule 8): `memory_operator_status` in the `govern` toolset, with a surface test and a skill example.

Depends on: GV24.

Acceptance: `make test-one T=packages/server/test/operator-status.test.ts`; `make test-e2e` with the pages' cases; `make api-check`; `make test-invariants`.

Guard: a whole-log answer: a disclosure entry refused under the option, a leak-suite probe, and a scan of the answer for any key, id of an item or actor's act. `research/results/h1-leakage.json` moves for the probe, with a `measurement` entry.

Out of scope: any act from these pages (signing, sealing, rotating stay on the machine and in MCP).

# @engram/server

The HTTP API over core (card E8.1, ADR [0027](../../docs/decisions/0027-http-contract-client-and-inspector.md)): one route table, a Hono app that serves it, the OpenAPI document generated from it, its authentication (card E8.12), the listener, the decision export, and the workspace opener every surface uses. `engram serve` runs it; the CLI and the MCP server call the same app in process. Back to the [root README](../../README.md).

## Rules

- **The route table is the contract.** Each route names its method, path, request and response schemas and a handler that calls the Plane or another core function, with no policy logic (AGENTS.md rule 1). `make api` writes `sdk/openapi.json` and the clients from it; never edit the generated files.
- **A decision is a response, not an error.** Allow, deny and ask are all 200 with their event. A request that fails its schema is 400, an explain by someone other than the reader is 404 `not_found`, the answer an unknown read id gets (card RD2), and a route whose card has not landed (`/distill`) is 501 naming the card.
- **Every caller is known, or the server says it is not** (card E8.12, ADR [0042](../../docs/decisions/0042-verified-actors.md)). `engram serve` refuses to start without one of: `--keys <file>` (local API keys, stored hashed, made by `engram key`), `--issuer` with `--jwks` and `--subjects` (JWT access tokens of one issuer, each subject mapped to the actor the operator configured; no claim widens it, and a source the caller sends is ignored), or `--insecure-loopback` (no authentication, actors self-asserted, loopback only). Every event a served request appends records who was authenticated, in a side table beside the event. A host other than loopback needs credentials and an https `--resource` (a TLS proxy in front).
- **Loopback guards.** On loopback, before any route runs, a request must carry a loopback `Host` with the server's port, an `Origin` (when present) equal to the server's own, a JSON content type for a body, and a body under 1 MiB; no CORS header is ever sent.
- **The server's clock stamps every event.** A request names no time of its own (card RV5); only a read may ask for validity at another time.
- **Noninterference outside a declared list** (card GV31, ADR [0047](../../docs/decisions/0047-by-id-read-and-scope-list.md)'s amendment). Two logs that agree on everything an asker may read answer it alike on every route, outside the fields `src/disclosure.ts` lists with their reasons (`engram doctor --disclosure`). `engram serve --noninterference` (the opener's `responses.noninterference`) removes the listed fields that change no decision (every event's seq, the audit statement's chain head, an eviction victim's id) and refuses a request naming a log position; the event it answers is the OpenAPI component `EventView`. `test/noninterference.test.ts` holds every route to it, and a route added without an entry fails.
- **The timeline's tables** (card GV59d4, ADR 0080). A log written before migration 25 is answered from its events until the tables are filled, and nobody waits for that: with `adoption`, or `timeline: "behind"`, the opener fills them behind its answers in batches of about 15 ms, resting between, and tries one that failed again ever more rarely; `POST /events` then says `preparing`; a command's open gives them about 200 ms; `timeline: "leave"` (the hook) none.
- **Guards on the text index** (cards GV5 and GV67). The opener (`openWorkspace`) builds the plane with `retrieval: { pipeline: "index" }` unless `retrieval: "store"` is given (`--retrieval store`), so every `POST /guard` finds its candidates by the plane's text index (`packages/core/src/plane/text-index.ts`) over the asker's readable scopes, each item's matched words its `term:<word>` components (a question with no indexed word, such as "why?", returns none); view as matches as that guard does, and every other route is the same under both. A workspace over deps a caller built itself (`workspaceOf`: the benchmarks, the runner) keeps the deps' own retrieval, the store's when unset, so no registered run moves. A log from before the index, or whose index is behind it, has it built once at open (`textIndexBuilt`), and the CLI says so on stderr. `inspectTextIndex` gives `engram doctor` the index's state by SELECT queries only.

## Main modules

| module | what it holds |
|---|---|
| `src/routes.ts` | `ROUTES` under `/api/v1`: `/items`, `/items/check`, `/read`, `/read/{itemId}` (one item by its id, card E8.14), `/guard` (the guard, card GV1: the first k of a read's items and the decision id, no adoption on its route and no event and no stage timing in its answer, the timings going to the decision export's spans; with `adoption` the opener adopts the store in the background, `backgroundAdoption` in `src/workspace.ts`), `/guard/stats` (card GV23: the app's guard statistics, `src/guard-stats.ts`, answered in process, under the waiver and to the actors `--stats-reader` names), `/guard/view-as` and `/guard/withheld` (card GV24: another actor's guard over the viewer's own read, and the withheld-recall counts, answered as the statistics are), `/scopes` (the scopes the actor can see, card E8.14), `/explain/{readId}`, `/promote`, `/supersede` (card L6), `/grants`, `/who-can-read/item` and `/who-can-read/scope` (card E2.13), `/twin/profile` (card TW6), `/twin/ask` (a question to a person's twin read as the actor, evidence or one refusal, refused with 403 `unverified_actor` under `--insecure-loopback`, card TW13; since card TW17 with card TW15's labelled, stamped evidence answer beside it, `answer`), `/twin/answer/evidence` and `/twin/answer` (card TW17: the evidence of a colleague's ask of the actor's own twin, and the prose composed from it decided by core's citation check, labelled, stamped and recorded as model content of the actor's scope; `renderTwinAnswer` injects card TW15's rendering, which is why the server depends on `@engram/tag`), `/twin/ask-person` and `/twin/asks` (a question sent to the person, and the asker's list, card TW16; the first refused with 403 `unverified_actor` under `--insecure-loopback`), `/approvals/answer` (the owner's answer, on the authority side so a delegated call reaches core with its delegation stated, card TW16), `/twin/disclosures` (the actor's own record of what was told to whom: each read through its grants and each ask of its twin, with who, how verified, when, which items and which grant; answered only from the actor's own person context; appends no event; card TW14), `/twin/interview` and `/twin/interview/answer` (card TW9), `/twin/facts` (the keyed write of one profile fact, card TW7), `/twin/confirm` and `/twin/confirm/check` (the person's confirmation of a guess, card TW8: on the authority side so a delegated call reaches core with its delegation stated, from the credential or the MCP authority client's header, never the body), `/export` (the rows of a bundle, card E9.8, version 2 with each row's portability class and an optional `portable`, card TW31), `/retain`, `/events` (what `visibleEvents` lets the viewer see; card GV59d4: with `limit`, `order`, a cursor either way, `filter` and `counts`, a page of it and how many there are, read without the log), `/events/attestations` (whose act each of those events was, card TW4), `/policy`, `/lint`, `/simulate`, `/distill`, `/bypass`, `/viewer`, `/health` |
| `src/contract.ts` | the request and response schemas, built from core's; `EventView`, the event under `responses.noninterference` (card GV31) |
| `src/disclosure.ts` | the declared list (card GV31): per route, each answer field that may still depend on what the asker may not read, why, and what `responses.noninterference` does with it; `noninterferent` and `noninterferenceRefusal`, which `src/app.ts` applies under the option |
| `src/app.ts` | `createApp(workspace, options)`: the guards, the error mapping, and the app as a fetch function |
| `src/guard-stats.ts` | card GV23: `GuardStats`, the app's fixed-bucket histograms per guard stage (the plane's whole call and the served time too), counts per bucket only, each guard's buckets found once by `bucketIndex`'s binary search, the first guard after start apart, each surface counted, the guards that released nothing; `request`, the plumbing the app builds for the guard and statistics routes alone; `statsAllowed` (who may read them, decided only when the statistics route asks), `sloReport` (the warm guards against card GV2's proposed level as its table sets them, never a verdict on it) and `readGuardBudget` |
| `src/admission.ts` | card GV22: `Admission`, the served guard's admission control (a queue of guards held at once, each actor's share of it and token bucket, a wait bound; a refusal is core's `refusedGuard`, 200 with an empty context and a `Retry-After` header, nothing appended, counted by `GuardStats`), on the served path only (`AppOptions.admission`, set by `engram serve` and `engram mcp --http`); `KeyLimits`, the wrong-key limits per key id and per client, only a failed key counted, hashes capped, refusing 429 before scrypt; `clientOf`, who the client is, through `--trusted-proxy` (what an operator sets: [docs/serving.md](../../docs/serving.md)) |
| `src/governance.ts` | card GV32b: `watchMemberships`, the key and subjects files reread at a request that finds them changed and every 60 seconds, each actor whose memberships, level or source changed recorded by core as one `engram/membership/change` event; the policy a governed log opens under is recorded by `openWorkspace` (`governance`), and `/policy/history` lists both |
| `src/openapi.ts` | `openApiDocument()`, the OpenAPI 3.1 document of the table |
| `src/auth.ts`, `src/keys.ts`, `src/attest.ts` | the bearer credential to the configured actor (JWT through jose, or a local API key), the key file, and the attestation recorded beside each served event (card E8.12) |
| `src/export.ts` | sends each decision appended after start as a content-free OpenTelemetry span to an OTLP/HTTP endpoint or a JSONL file, only when `--otlp` or `--export-jsonl` names one (card E8.13, ADR 0043); a served app flushes it after its answer, in the next turn, and closing it flushes what is pending (card GV23's fix pass) |
| `src/listen.ts` | `listen`: 127.0.0.1, `::1` or localhost, and another host only with credentials |
| `src/static.ts` | serves the built inspector (`packages/ui/dist`) at `/` with a strict Content-Security-Policy |
| `src/workspace.ts` | `openWorkspace`: the log (SQLite or Postgres, default `<home>/.engram/engram.db`), the policy (a preset or a YAML file) and the store, for the server, the CLI, the MCP server and the pi package; secrets in a database URL are redacted from every message |
| `scripts/api.ts` | run by `make api`: writes `sdk/openapi.json`, the client `sdk/ts` (`@engram/sdk`) and `packages/ui/src/api` |

## Use

```sh
make ui                     # once, so / serves the inspector
engram serve --root <store folder> --owner alice --insecure-loopback --as person:alice --member person:alice
engram key create --keys keys.json --as person:alice --source user --expires 2027-01-01T00:00:00Z   # or a key, printed once
engram serve --root <store folder> --owner alice --keys keys.json
curl -s http://127.0.0.1:7313/api/v1/health      # {"status":"ok","schema_version":2}
```

From TypeScript, use the generated client rather than raw fetch:

```ts
import { createEngramClient } from "@engram/sdk";
```

## Test

```sh
pnpm --filter server exec vitest run
make api-check              # the generated contract and clients match what is committed
```

`test/contract.test.ts` hits every route, `test/security.test.ts` each loopback and body rule, `test/errors.test.ts` the error mapping, `test/ui.test.ts` the static files and their paths, `test/rv5.test.ts` the server clock and the sweep before a read, `test/auth.test.ts`, `test/keys.test.ts` and `test/attestation.test.ts` the verified actors, `test/chain.test.ts` the chain under served writes, `test/export.test.ts` the decision export, `test/supersede.test.ts` the supersede route and `test/import-cap.test.ts` the import's trust cap.

## What is next

- The `/distill` route answers 501 until `Plane.distill` is wired (backlog).
- From the second absorb plan ([`docs/tasks/absorb-plan-2.md`](../../docs/tasks/absorb-plan-2.md)), none merged yet: the routes of the approval queue (cards E2.19 and E8.8) and a cross-surface parity and leak suite over this API, MCP and pi (card E8.16).

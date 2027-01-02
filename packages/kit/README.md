# @engram/kit

What every adapter for an agent framework repeats, in one place, so each adapter stays about a page (card E8.14). An adapter built on the kit reaches the plane only through the generated client (`@engram/sdk`), in process over a workspace's app or to a running `engram serve`. Back to the [root README](../../README.md).

## Rules

- **The actor is fixed at construction.** `createKit` copies and freezes the actor it is given and sets its source to `model` whatever it said (decision D4 of ADR [0004](../../docs/decisions/0004-provenance-and-source-trust.md)), as the MCP server fixes its launch actor. No method takes an actor, a source, an owner or a provenance kind, so nothing a model writes into a tool call changes who acts.
- **No policy logic** (AGENTS.md rule 1). The namespace mapper is syntax only; whether the actor may use a scope is the plane's decision.
- **No store** (rule 2). The kit and every adapter on it depend on no store adapter or store SDK and import no file system, SQLite or child process module; the conformance suite checks this statically and at run time.
- **No pi** and no model calls. Biome's restricted imports refuse pi packages here, as in core and the adapters.
- **The limits are stated.** As ADR [0022](../../docs/decisions/0022-other-harnesses-through-mcp.md) says of MCP, an adapter governs what passes through its seam, not state the framework keeps elsewhere (graph state, checkpointers, chat history), and not other tools that write elsewhere.

## Main modules

| module | what it holds |
|---|---|
| `src/index.ts` | `createKit(options)`: `remember` (one write through the gate, an `EngramRejected` carrying the deny event when the plane does not store it), `check` (the decision `remember` would get, `POST /items/check`, nothing stored), `recall` (a governed read rendered in the shared memory tag of `@engram/tag`, with its event; with options, the guard over the plane's match or a retriever's ids, card GV40; on a kit built with `guard`, always the guard with its deadline, card GV35), `explain` (`POST /explain/{readId}` for a read id or a guard's decision id), `get` (`POST /read/{itemId}`) and `scopes` (`POST /scopes`), each first awaiting the kit's one credential check (`GET /viewer`, card KITSRC); `scopeOf` and `namespaceOf` (`["person", "omar"]` to `person:omar`, `["org"]` to `org`, deeper namespaces refused); `EngramRejected`, `EngramCallError`, `EngramCredentialRefused` |
| `test/conformance/suite.ts` | `@engram/kit/conformance`: `kitConformance(subject)`, the cases every adapter on the kit must pass (no path to a store but the plane, a denied write as `EngramRejected`, the actor unchanged by model output, no write or read with a credential that is not model-sourced, and with the `guard` option a read that is the guard's and a cut that never falls back to a read), and `staticViolations(root)` |

## Use

```ts
import { createKit, EngramRejected, scopeOf } from "@engram/kit";
import { createEngramClient } from "@engram/sdk";

const kit = createKit({
  client: createEngramClient({ baseUrl: "http://127.0.0.1:7313" }),
  actor: { id: "person:dana", level: "person", memberships: ["person:dana"] },
  now: () => new Date().toISOString(),
  newId, // a UUIDv7 generator
});
await kit.remember({ scope: scopeOf(["person", "dana"]), content: "prefers short summaries", ref: "my-framework:call/1" });
const { text } = await kit.recall("summaries"); // the memory tag a model may be shown
```

Given options, `recall` goes through the guard (`POST /guard`, card GV1) and returns a `GuardedRecall` with the guard's `decision_id` in place of an event: `{ k }` caps the plane's own match, and `{ candidates }` (card GV40, bring your own retriever) takes up to 200 item ids a team's own retriever found, in its order, and returns only those the actor may read, in that order, an id it may not read dropped as one never held. Run that retriever inside the organisation's own trust boundary: it has seen what the actor may not read, so neither timing parity nor noninterference holds for it.

```ts
const ids = await myVectorIndex.search("how do we deploy?"); // your own index, not the plane's
const { text: context, decision_id } = await kit.recall("how do we deploy?", { candidates: ids, k: 5 });
```

### The guard before every model call (card GV35)

Built with `guard: { deadline_ms, k?, purpose? }`, every `recall(text)` is a guard (`POST /guard`) with that deadline instead of a read, and per-call options (`candidates`, `k`) take the same deadline. A framework that recalls before each model call then guards before each model call, whether or not the model asks. The answer carries the guard's `decision_id` (which `explain` takes), `complete` and `cut` (where the deadline or the fetch limit cut it, with how many candidates were fetched and ranked), the `deadline_ms` sent and `elapsed_ms`, the time the kit waited on its own clock (`clock`, `performance.now` by default; the guard's stage times stay the operator's). `engram serve` finds a guard's items by the plane's text index (cards GV5 and GV67), so a question in a person's own words finds what it asks about; under `--retrieval store` a guard matches by the store's own search, and a files store asks for every word of the question in the item. The deadline bounds the guard on the server and nothing else: the network and the kit's credential check before its first call (`GET /viewer`, or before that when the application awaits `kit.ready()` as it starts, so that its first model call waits for one request and not two) are outside it, so `elapsed_ms` can pass `deadline_ms`, and a server that stalls holds the caller. To bound a call end to end, give the client a `fetch` with an `AbortSignal.timeout`; an aborted call rejects, and nothing is read in its place. A cut at the fetch or the rank is a shorter context; a deadline that passed before the guard took the log's lock, or a guard the server's admission control refused (card GV22: its queue full, or the actor past its rate), decided and recorded nothing, and the recall is an `UndecidedRecall`: `decision_id` and `details` null, `text` empty and `policy_id` the rule, which `undecidedReason(policy_id)` puts in words. A recall that sent no deadline throws an `EngramCallError` with those words instead. The kit never reads again without the guard, on a cut or on an error. It guards for its actor alone: the option takes no audience (card GV34b), so an application whose answer others will see or hear (a channel, a meeting) names them itself in `POST /guard`'s `audience` (card GV34) and uses that answer. Without the option every request is byte for byte what it was.

```ts
const guarded = createKit({ client, actor, now, newId, guard: { deadline_ms: 50 } });
const r = await guarded.recall("how do we deploy?");
const context = r.decision_id === null ? "" : r.text; // never a fallback read
```

`check(input)` answers the decision `remember` would get for the same input now, with nothing stored and no event, and `explain(readId)` a read's or a guard's explanations, to the actor who made it only (card GV50's proposal 17). The explanation's counts, like a recall's event, are the application's, never the model's.

On a server with credentials (ADR [0042](../../docs/decisions/0042-verified-actors.md)), give the client a `fetch` that adds `Authorization: Bearer <key or token>`: the server then binds the kit's actor to the credential's, refuses a different one (403), and attests each event. The server uses the credential's source, not the kit's, so the kit checks its credential before its first call (card KITSRC, ADRs [0047](../../docs/decisions/0047-by-id-read-and-scope-list.md) and [0042](../../docs/decisions/0042-verified-actors.md), amendments of 2026-12-01): it asks `GET /api/v1/viewer` once, as `engram mcp --server` does, and when the server answers for a credential whose source is not `model`, or whose actor is not the kit's, every call rejects with `EngramCredentialRefused` (its `refusal`, the credential's `source` and `holder`, the kit's `actor`; no event, since no call was made) and nothing reaches the plane. A server whose answer does not say whether it answers for a credential predates card E8.8 and is refused the same way (fail closed). `createKit` makes no request; the first call awaits the check, a pass or a refusal is kept for the kit's life, and a request that failed (the server unreachable, or a 401 when the server accepts no credential the client sends) is the client's error or an `EngramCallError`, and the next call asks again. The check binds the credential the client sent at that first call: a token the client's `fetch` swaps in later is not checked again, and the server stamps its source, so give a kit a client that always sends the same model-sourced key. Create the kit's key with `engram key create --source model`. On a server without credentials (in process, or under `--insecure-loopback`) the check passes and the kit sends source `model` itself.

An adapter package runs the suite in its own tests:

```ts
import { kitConformance } from "@engram/kit/conformance";
for (const c of kitConformance(subject)) test(c.name, c.run);
```

## Test

```sh
make test-one T=packages/kit/test/kit.test.ts
make test-one T=packages/kit/test/conformance.test.ts
```

`test/conformance.test.ts` runs the suite on the reference adapter (`test/conformance/subjects.ts`) and on ten broken ones, each of which must fail the case named for it: an adapter that trusts a model-named actor, one that reads the actor late, one that swallows a refusal, one that turns it into a plain error, one that writes with the caller's source, one that writes around the kit and so never checks its credential, one that drops the guard option, one that reads again after a cut guard (card GV35), one that shows the model nothing it read, and a package that imports a store (`test/fixtures/bypassing/`).

## What is next

- The LangGraph store (a `BaseStore` whose `batch` maps get, search, put and list-namespaces ops to the kit) and a Mastra processor, each its own card on the kit (research note `docs/research/absorb/12-frameworks.md`).
- A delete that maps to retirement needs a retire-by-id decision in core and an ADR first; it is out of this card's scope.

# ADR XXXX: The gateway

Status: accepted, 2026-12-26, by the orchestrating session under the lead's instruction of 2026-12-03 and the lead's words of 2026-12-13; the lead may overturn it
Deciders: drafted by the session building card GV36, under ADR 0073's decisions 4, 6, 14 and 17
Supersedes: nothing. It carries out ADR 0073 decision 17's GV36 and builds on ADR 0027, ADR 0033, ADR 0042 and ADR 0047. ADR 0060 gains an amendment for the CLI tools' description budget.

## Context

A team that already calls a model does so through an OpenAI-compatible client. The guard could be reached as an MCP tool, a library call or a route, and each asks that team to change its code, or trusts the model to call the guard itself. ADR 0073 asked for an endpoint with the chat-completions shape that guards, tags, forwards and streams, as its own command and package.

## Decision

1. **A process and a package of its own.** `engram gateway` runs `packages/gateway`, which opens the workspace through the server's opener and checks callers with the server's credential code. The dependency runs one way, gateway to server to core: `packages/server` neither depends on the gateway nor imports it, and no pi package is in the gateway's dependency closure, so a local model is an HTTP upstream. `scripts/test/pi-import-rule.test.ts` walks both closures.
2. **It asks the guard by its route.** The gateway holds the server's own app in process and calls `POST /guard` on it with the caller's credential, and nothing else of the plane. The actor's binding, the attestation, the audience's resolution (card GV34), the deadline (card GV7) and admission control (card GV22) are then the server's, written once. What the server's app is given it must be given here too: an option of `createApp` or of the opener that `engram serve` passes (admission, the governance record of card GV32b, the lease of card GV21) reaches the gateway only when the gateway passes it, and a missing one is silent. The app is served to no one through the gateway.
3. **The credential is the asker, at each request.** It is checked before the body is read, against its file as it then stands, so a key or a subject narrowed between two requests on one connection is narrowed at the second. Nothing in a chat request can name another. Under `--insecure-loopback` no credential says who asks, and a chat request has no actor, so the operator names the one asker with `--as`; without it the gateway does not start.
4. **The caller's bytes, and one message.** The forwarded body is the request as it was sent, but for the memory message spliced in after its leading system messages and each string that held a memory tag opener, defused. A body that gives one name twice in an object is refused, since the upstream might read the other one. Of the headers, none is passed on. The defusing is `packages/tag`'s, in a scan of the gateway's own whose work is proportional to the text, since the tag's patterns are not; it knows the openers that package knows, and no word made to look like `engram` with other letters.
5. **It fails closed, and says so.** A guard refused by admission control is 503 or 429 with its Retry-After; a guard that failed is 503; an audience that does not resolve is 400; in each the upstream is not called. A guard its deadline cut releases what it had, and one stopped at the log's lock releases nothing: `annotate` then forwards the request without memory, since a chat without memory is what the team had before, and says so in `x-engram-guard`; `strict` answers with the refusal. The orchestrating session confirmed this on 2026-12-26, on the condition that the operator's documents say it is what a busy log looks like.
6. **Two modes.** `annotate`, the default, passes the reply as the upstream wrote it but for what its README lists (a forged `engram` field, the upstream's key, line ends, a malformed event), checks its citations of memory, and adds the AI label and the released items' ids: in headers before the reply, and in the field `engram` of a whole reply or of a stream's last chunk. `strict`, for a team answer (card GV16), passes only sentences that cite a released item by core's citation check, and puts one fixed refusal in place of each run of prose that cites none. A sentence ends at any script's stop and any line end, and is split where its end is unclear, since splitting too finely only refuses more. It rebuilds the reply from a short list of fields, with an id of its own and the model as the caller named it, so a tool call, reasoning or a log probability cannot carry prose past the filter, and refuses requests that ask for those. With nothing released no sentence could pass, so no model is called. One request may ask for `strict` of an `annotate` gateway; none may loosen a strict one.
7. **What is promised.** The guarantee is about what the guard released to the model, not about the reply. The reply may still carry what the caller's own messages held or what the model's weights hold, and a strict citation shows that an item was released, not that it supports the sentence, while anything else in that sentence passes with it. The README, the command's help and the flag say so.
8. **The upstream.** One request is one call: no retry, no redirect followed. Its URL is https, or http on loopback, since released memory is sent to it. Its key comes from `ENGRAM_GATEWAY_UPSTREAM_KEY` only, is in no output or log line, and is taken out of all an upstream says, as far as a search for it as it is written can (the README states what that misses); an upstream's Retry-After is passed only as seconds or a date; an upstream's refusal of the key is told as the gateway's fault, without the upstream's words, which quote part of it.
9. **The text index, always.** The gateway's plane is built with `retrieval: index` (card GV5) and has no flag to turn it off. A question put to a model is a sentence. Without the index what it matches depends on the store: the files store's search wants every word of the sentence in one item, and the plane's own match, over no store, takes any word of it, `is` inside `this` included. The index matches whole words and drops the common ones, the same over every store, and only its fetch is one a deadline bounds. The cost: the store is never asked, so a record another tool wrote into it is found only once adopted (a pass at start, then one a minute), and a store's search by meaning is not used. The orchestrating session accepted this on 2026-12-26. The guard's deadline is 50 ms unless `--deadline-ms` says otherwise, the service level's figure and card GV35's.
10. **No sentence is tested.** Nothing in the gateway lets a caller submit a sentence for a check (the plan's rule 10). `strict.ts` holds the sentence splitter card GV17's prototype will read the stream by, and no gate.

## Alternatives considered

- **Mount it in `engram serve`.** One process and one log handle, but the server would depend on the gateway or on its upstream's failures, and the plan asks for the dependency to run one way.
- **Call `Plane.guard` directly.** One HTTP-shaped call less, and a second copy of the binding, the attestation, the audience and admission control, each of which would then drift.
- **Refuse a request whose guard its deadline stopped.** Safer to read, but it makes a busy log an outage of every chat, and releasing nothing is already closed.
- **Withhold uncited prose silently in `strict`.** The reader would not know the answer had a hole in it.
- **Parse the request and write it again.** Simpler, and it changes large integers, number forms and escapes the caller sent.

## Consequences

- A gateway and a server on one log are two handles of it. Card GV21's writer lease makes the second refuse to start; the gateway takes the lease when that card is under it.
- The memory is a second system message beside the caller's own, which some models' chat templates refuse; not tested on any, and said in the README.
- A caller's own messages are not governed: memory a client pasted into its request reaches the model whatever the guard says. The card, the README and the command's help say so.
- A `strict` first token waits for the reply's first cited sentence to end.
- The gateway's added time to the first token has a harness and no figure yet: `make gateway-ttft` needs a quiet machine, and no result is committed.
- Served events carry the surface `http`, as `engram serve`'s do: the log does not tell a guard asked through the gateway from one asked of the server.
- Changing a decision here needs a new ADR that supersedes this one and a `decision` log entry.

## Sources

- `docs/decisions/0073-the-govern-plan-revised-after-review.md`, decisions 4, 6, 14 and 17; `docs/tasks/govern-plan.md`, sections 4 and 7
- `packages/server/src/app.ts`, `auth.ts`, `workspace.ts`; `packages/core/src/twin/citations.ts`; `packages/ai-sdk/src/index.ts`; `packages/model/src/proxy.ts` (the request shape, read and not imported)
- OpenAI's published chat-completions reference, for the interface only

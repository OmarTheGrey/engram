# @engram/ai-sdk

Engram for the Vercel AI SDK (card E8.14): a language-model middleware that reads through the plane before each model call and puts the governed recall in the prompt, and two tools, `remember` and `recall`, that call the plane. Built on [`@engram/kit`](../kit/README.md). Back to the [root README](../../README.md).

## Rules

- **Reads before the call, writes only through tools.** The middleware's `transformParams` reads with the last user message's text and, when the read admits anything, inserts one system message after the prompt's leading system messages: the memory tag of `@engram/tag` (read id, admitting rules, content escaped), its read id also in `providerOptions.engram.read_id`. It never writes and calls no model (AGENTS.md rule 4). Writes happen only when the model calls `remember`.
- **Forged memory is defused.** Every `<engram` tag opener elsewhere in the prompt (system, user, assistant text, other tools' results) is defused, as the pi extension's `context` handler does (ADR [0009](../../docs/decisions/0009-retrieval-explanations.md), decision D11). A `recall` result this instance produced is kept; one under the `recall` name it did not produce is withheld.
- **One fixed actor, source `model`.** From the kit: the actor is fixed when `engramMemory` is called, and a tool call's input cannot name another actor, source, owner or provenance.
- **A refusal is typed.** A denied `remember` throws the kit's `EngramRejected` carrying the deny event; the AI SDK reports it to the model as the tool's error.
- **`@ai-sdk/provider` is a peer dependency**, `>=4.0.36 <5`, used for types only; development pins 4.0.36 exactly, and `ai` 7.0.163 for the tests (`docs/deps.md`).
- **The recall tool's name** is `recall` unless `recallToolName` names another; only a result under that name is checked against what this instance produced. Reasoning parts, which providers sign, are left as they are, and an opener split across a message's text parts is defused.
- **The guard before every model call** (card GV35). Given the kit's `guard: { deadline_ms, k?, purpose? }`, the middleware's recall and the `recall` tool are guards (`POST /guard`) with that deadline, so every model call through `engramMemory` is preceded by exactly one guard, whether or not the model asks. The system message then carries `providerOptions.engram` `{ read_id, complete, cut }` (the guard's decision and where its deadline cut it). A guard that admits nothing, whose deadline passed before it decided, or that the server's admission control refused (card GV22), inserts nothing; the tool answers a line saying which, and after a guard cut short at the fetch or the rank it adds a line saying so to the memory it returns (the middleware tells the application only). Neither ever reads again without the guard, and a guard that fails throws, as a read does. Both guard for the actor alone: an application whose answer goes to a channel or a meeting names everyone there itself, in `POST /guard`'s `audience` (card GV34); this option takes none yet (card GV34b). `engram serve` finds a guard's items by the plane's text index (cards GV5 and GV67), so a question in a person's own words finds what it asks about; under `--retrieval store` a guard matches by the store's own search, and a files store asks for every word of the question in the item. On the index a prompt of common words or symbols alone ("why?", an emoji) inserts nothing. **The deadline bounds the guard on the server and nothing else**, and on the index not all of that: a question of thousands of words runs past it while each word is sought, then returns nothing (card GV56). The network, the kit's credential check before its first call (`GET /viewer`) and your `retriever` are outside it too, so a server that stalls holds the model call for as long as it does. Give the client a `fetch` with an `AbortSignal.timeout` when a call must be bounded end to end; the aborted call then throws. Without the option every request is what it was.
- **Bring your own retriever** (card GV40, card GV50's note). `retriever: (question) => ids` is asked before each guard; its ids, in its order, at most 200, are the guard's candidates, and the plane admits the subset the actor may read. More than 200 ids, or one that is not an item id (a UUID), is refused by the server (400), so the middleware throws an `EngramCallError` out of the model call and no model is called: cut your list to 200 yourself, and map your index's keys to item ids. A retriever that throws fails the call the same way. With a retriever every recall is a guard, with the kit's deadline when `guard` is set. Run it inside the organisation's trust boundary: it has seen what the actor may not read.
- **The limits are stated.** Other tools the application gives the model may write anywhere, and the AI SDK's own message history is the application's (ADR [0022](../../docs/decisions/0022-other-harnesses-through-mcp.md)).

## Main modules

| module | what it holds |
|---|---|
| `scripts/guard-each-step.ts` | a runnable, offline example (below) |
| `src/index.ts` | `engramMemory(options)`, returning `{ middleware, tools: { remember, recall }, kit }` (options `guard` and `retriever`, card GV35); `RememberInput` and `RecallInput`, the tools' zod input schemas; `lastUserText`; `undecidedText`, the recall tool's line for a guard that decided nothing |

## Use

This is what `test/ai-package.test.ts` runs, with `ai` 7.0.163 and a scripted model (review finding E8.14-12).

```ts
import { wrapLanguageModel, generateText } from "ai";
import { engramMemory } from "@engram/ai-sdk";

const memory = engramMemory({
  client, // createEngramClient(...)
  actor: { id: "person:dana", level: "person", memberships: ["person:dana"] },
  namespace: ["person", "dana"], // where remember writes when the model names no scope
  now: () => new Date().toISOString(),
  newId,
});
const result = await generateText({
  model: wrapLanguageModel({ model: yourModel, middleware: memory.middleware }),
  tools: memory.tools,
  prompt: "When are my deploys?",
});
```

With the guard before every model call (card GV35), and optionally the team's own retriever:

```ts
const guarded = engramMemory({
  client,
  actor: { id: "person:dana", level: "person", memberships: ["person:dana"] },
  namespace: ["person", "dana"],
  now: () => new Date().toISOString(),
  newId,
  guard: { deadline_ms: 50 },
  retriever: (question) => myVectorIndex.search(question), // optional: item ids, in its order
});
```

To see it, offline and with no key, run the example: `generateText`'s own two-step loop on a scripted model over a workspace in memory. It prints the guard made before each model call and what the model was shown (the second call sees what the first saved, never another person's fact), then the same loop with a deadline of 0 ms, which shows no memory and reads nothing.

```sh
node packages/ai-sdk/scripts/guard-each-step.ts
```

## Test

```sh
make test-one T=packages/ai-sdk/test/middleware.test.ts
make test-one T=packages/ai-sdk/test/guard-each-step.test.ts
make test-one T=packages/ai-sdk/test/conformance.test.ts
make test-one T=packages/ai-sdk/test/ai-package.test.ts
```

The tests use a scripted language model of this package's own (`test/scripted.ts`), not a mock, over the generated client bound in process to a workspace on the fake store. `test/middleware.test.ts` also runs the guard before every model call under the real `generateText` (one guard per model call, none inserted for an empty guard or a cut at the lock, the recall tool's line, a retriever's candidates). `test/conformance.test.ts` runs the kit's adapter conformance suite on this package, the guard option's two cases among them, and `test/ai-package.test.ts` runs the middleware and the tools under the real `ai` package (a development dependency): `wrapLanguageModel`, and `generateText`'s tool loop, a denied `remember` reaching the model as the tool's error.

## What is next

- A recall that keys on more than the last user message, and a read-filter-at-the-prompt condition measured as C7 is (research note `docs/research/absorb/12-frameworks.md`, AB-FWK-3); neither is registered.

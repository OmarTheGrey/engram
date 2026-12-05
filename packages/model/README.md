# @engram/model

The model-call layer the benchmarks and the runner share (ADR [0033](../../docs/decisions/0033-shared-model-package.md)): the cached, seeded call every model call in a run goes through (ADR [0017](../../docs/decisions/0017-cached-metered-seeded-model-calls.md)), the scripted models every test uses, the cassette proxy that gives an outside harness the same guarantees (card B10, ADR [0036](../../docs/decisions/0036-cassettes-beyond-the-repository.md)), the local NLI scorer the contradiction lint's tier uses (card L7, ADR [0048](../../docs/decisions/0048-local-nli-tier.md)), and the local models: a GGUF run in process on node-llama-cpp as one more pi-ai provider, `local` (card TW48). Back to the [root README](../../README.md).

## Rules

- **It imports core and pi-ai only**, never `@engram/bench` or `@engram/runner`, so both can import it without a cycle. It reaches pi-ai for the faux provider behind the scripted pi model.
- **One cache key everywhere:** (benchmark item, condition, preset, store, model, seed, prompt hash), computed by `cacheKey`. The prompt hash covers the whole request, tool definitions and tool calls included.
- **Offline, a miss is an error.** Under `ENGRAM_OFFLINE=1` (set in CI) a call that misses the cache throws `OfflineMissError` instead of reaching a model.
- **Scripted models fail loudly.** A request the table has no answer for throws, naming its hash, model and seed.
- **The proxy never records in replay mode**, and refuses recording under `ENGRAM_OFFLINE=1`.
- **A local model names its build.** Its model id is `local/<name>/<backend>-<fingerprint>`, the fingerprint a hash of the GGUF's sha256, the backend, node-llama-cpp's version and the load and decoding settings, so a reply recorded on one build never answers another. Every call takes a seed (an unseeded one is refused) and starts on an empty context. Its weights are fetched only by `make local-model`, refused under `ENGRAM_OFFLINE=1`, and never in a test.
- **A replay is exact; a fresh recording may differ.** A replay returns what the cassette holds, with zero calls and no weights. A fresh recording on the same build may differ, on tool turns most, so the demonstration's scenes default to their cassettes. A tool turn is generated under a grammar that admits only a well-formed call (tagged, or one bare call object) or a plain answer, read strictly (a call that echoes the conversation is not one), asked again under the same seed up to three times, then failed closed.

## Main modules

| module | what it holds |
|---|---|
| `src/cached.ts` | `cached(inner, options)`: wraps a call with the cache and its usage ledger, so concurrent identical calls reach the model once; `cacheKey`, `memoryCache`, `fileCache` (a cassette folder), `OfflineMissError`, `TransientCallError` |
| `src/scripted.ts` | `scriptedModelCall(table)`: a core `ModelCall` that answers from a table keyed on the request's hash; `scriptedPiModel` for pi SDK sessions; `scriptedChatCall` for the proxy's tests, with tool calls |
| `src/proxy.ts` | `startProxy(options)`: a loopback server speaking OpenAI's chat-completions API (`POST /v1/chat/completions`), each request served through the cache; the experiment cell comes from the start-up configuration and `x-engram-*` headers; embeddings and streaming answer 501 until a harness needs them; `checkHarnessEndpoint` refuses a harness pointed anywhere else |
| `src/nli.ts` | card L7's scorer: a pinned cross-encoder whose weights are fetched by sha256 into `.engram/upstream/` and never committed, injected into core as `ModelCall` is, every score cached by model hash, runtime version and pair hash; `make nli-scores` and `make nli-determinism` run it |
| `src/local.ts` | card TW48: the registry (`research/configs/local-models.json`), the fetch and the sha256 check (`fetchLocalModel`, `verifyLocalModel`), the build in the model id (`localModelId`, `resolveLocalModel`), the pi-ai provider (`localProvider`: text, tool calls, an OpenAI `response_format` schema, LoRA adapters given to the provider or the `ModelCall` and named in the model id by sha256 and scale, `loraAdapter`) and a `ModelCall` (`localModelCall`); the sidecar of the last full hash (`verifiedSidecar`); `standInEngine`, a scripted stand-in for tests |
| `src/local-tools.ts` | how a tool turn is asked and read, pure: Qwen3's ChatML with the hermes tools (`chatmlPieces`, the template's markers as special tokens, message text always text), the tool-turn grammar (`toolTurnGrammar`), the strict reader with its echo check (`readToolTurn`, `heardIn`) |
| `src/local-llama.ts` | the real engine: node-llama-cpp on its prebuilt CPU, CUDA or Vulkan binary (`ENGRAM_LOCAL_BACKEND`), no network and no compiler, one call at a time on an empty sequence, a call with no tools by the model's own chat template, a tool turn as a completion under the tool-turn grammar, a schema as a grammar; imported only when a real model loads |
| `src/recording.ts` | where recording is allowed: only under `.engram/` or outside the repository, never into committed fixtures except by `make fixtures` |

## Use

The proxy is how MERIT and tau2-bench, which reach their models through LiteLLM, obey rules 6 and 7 without being ported: the harness is started with its API base pointed at the proxy, and every call it makes is answered from the cassettes.

```sh
make bench BENCH=merit     # MERIT through the proxy, replayed offline (the first run fetches its pinned harness over the network)
make bench BENCH=tau2      # tau2-bench through the proxy, replayed offline (the same)
```

A local model runs any live config with no key and no network (fetch it once first):

```sh
make local-model                  # 2.5 GB into .engram/models, checked by sha256
make run CONFIG=research/configs/rn1-gatemem-probe.json MODEL=local/qwen3-4b-instruct-2507-q4_k_m LIVE=1
make run CONFIG=research/configs/rn1-gatemem-probe.json MODEL=local/qwen3-4b-instruct-2507-q4_k_m REPLAY=1
ENGRAM_LOCAL_BACKEND=vulkan make local-model-speed   # tokens per second on this machine
make local-model-demo RUNS=20     # twenty fresh governed sessions, counting the governed reads
```

In a test, a scripted call stands in for a model:

```ts
import { scriptedModelCall } from "@engram/model";

const call = scriptedModelCall({ "<request hash>": '{"verdict":"pass"}' });
```

## Test

```sh
pnpm --filter model exec vitest run
```

`test/local.test.ts` is card TW48's acceptance: the provider's contract on the stand-in engine, the build in every key, the refusals for a missing or changed file, and one smoke test on the real GGUF that runs only when the file is on disk (skipped, with its reason printed, otherwise). `test/proxy.test.ts` is card B10's acceptance: a miss is an error, and a second run makes zero new calls. `test/scripted.test.ts` and `test/scripted-call.test.ts` cover the scripted models. The cached call and the cassettes are tested from the runner, which uses them (`packages/runner/test/model/cached.test.ts` and `cassette.test.ts`).

## What is next

- Embeddings and streaming through the proxy, when a harness card needs them.

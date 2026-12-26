# @engram/gateway

The gateway (card GV36, ADR [XXXX](../../docs/decisions/XXXX-the-gateway.md)): `POST /v1/chat/completions` in OpenAI's shape, in front of a model a team already uses. Each question is guarded first, as whoever asks it; what that person may read goes to the model in the memory tag; the reply streams back. A team changes one base URL. Back to the [root README](../../README.md).

**What it promises** is what the guard released to the model, not the reply. The reply may still carry what the caller's own messages held or what the model's weights hold; the gateway governs neither.

## Use

```sh
engram key create --keys keys.json --as person:dana --source user --expires 2027-06-01T00:00:00Z
ENGRAM_GATEWAY_UPSTREAM_KEY=... engram gateway --upstream https://models.example/v1 --keys keys.json --db engram.db
```

Point any OpenAI client at `http://127.0.0.1:7315/v1` with the Engram key as its API key. A local model server is an upstream too: `--upstream http://127.0.0.1:8080/v1`, with no key. To try it with no keys, `--insecure-loopback --as person:dana` guards every request as dana.

A log has one writer: do not run the gateway beside `engram serve` on the same log.

## Modes

| | `annotate` (default) | `strict` |
|---|---|---|
| for | ordinary chat | an answer a team will rely on |
| the reply | passes as the upstream wrote it | only sentences citing a released item; one refusal in place of each uncited run |
| citations | each checked: `verified` when the item was released for this request | only verified ones are shown |
| tools, JSON formats, log probabilities | pass | refused (400) |
| nothing released | the model is asked without memory | the refusal, and no model is asked |

## What a caller sends and gets

Request headers, all optional: `x-engram-audience` (who else will see the answer, actor ids separated by commas: only what everyone may read is released), `x-engram-purpose` (one of the policy's purposes), `x-engram-mode: strict`.

Reply headers: `x-engram-mode`, `x-engram-asker`, `x-engram-guard` (`complete`; `cut`, a shorter context; `undecided`, the deadline left nothing; `none`, no question in words), `x-engram-guard-cut`, `x-engram-read-id` (for `engram explain`), `x-engram-released` (ids) and `x-engram-label` (the AI label). The same, with the citations and whether the reply is whole, is in the field `engram` of a whole reply, and of a stream's last chunk before `[DONE]`.

## What a busy log looks like

Each guard has a deadline (`--deadline-ms`, 50 ms unless you say otherwise), and it must take the log's lock to record what it releases. When other work holds the lock past the deadline, the guard decides nothing and releases nothing. `annotate` then sends the question on without memory, with `x-engram-guard: undecided` and `x-engram-guard-cut: engram/guard/deadline; stage=lock` in the reply's headers, no `x-engram-read-id`, and a label saying that no memory was released; `strict` answers with the refusal and asks no model. So on a busy log chat goes on, its answers know nothing of the team's memory, and nothing else tells the person reading them.

An operator should count `undecided` replies. A few after a start, or during a long write, are expected. A steady share means the log is too busy for the deadline: give it more time, or give the log less to do. `cut` is the milder case: the guard released some of what it found.

## What it can find

The gateway always finds memory by the plane's text index, over every store, and has no flag for anything else.

- **It knows what the log holds**: every item written through the plane, and every record adopted from the store. The store itself is never asked.
- **A record another tool wrote into the store** is not indexed until the gateway has adopted it, in a pass when it starts and one a minute after that. Until then no question finds it.
- **A store's own search is not used**, so neither is a search by meaning such as Mem0's. A question finds an item only by a word they share: whole words, no stemming (`start` does not find `starts`), common words left out.
- **A question with no word left in it** ("why?") finds nothing.

`engram doctor` says whether the index agrees with the log, and `engram log rebuild` builds it again.

## When something fails

| what | answer | the model |
|---|---|---|
| no credential, or a wrong one | 401 | not called |
| an audience id nothing is held for | 400, the same words whichever id | not called |
| the guard refused by admission control | 503 or 429, with Retry-After | not called |
| the guard could not decide or record | 503 | not called |
| the guard's deadline passed | 200, `x-engram-guard` says what was released | `annotate` yes; `strict` only if something was |
| the upstream unreachable, silent, or refusing its key | 502, 504, 502 | called at most once, never again |
| the upstream refusing the request | its own 4xx | called once |
| the upstream stopping mid-reply | a last chunk with `complete: false`, an error event, no `[DONE]` | |
| the caller hanging up | the upstream's call is ended | |

## Main modules

| module | what it holds |
|---|---|
| `src/app.ts` | `createGateway`: the request path, and the server's app it asks the guard of |
| `src/route.ts`, `src/json.ts` | the request read with the place of every value, so the memory message and each defused string are spliced into the caller's own bytes |
| `src/guard.ts` | `POST /guard` asked as the caller, and every way it can release nothing |
| `src/upstream.ts` | the one call: its URL's rules, its key, its timeouts, its errors |
| `src/stream.ts`, `src/strict.ts` | the server-sent events, `annotate`'s citation scan, `strict`'s sentence filter |
| `src/meta.ts` | the headers, the label, the metadata |
| `src/main.ts` | `listenGateway`, the process |
| `src/probe.ts` | one question through a running gateway, for the MCP tool `engram_gateway_probe` |
| `bench/ttft.ts` | the added time to the first token, in pairs (`make gateway-ttft`); **not measured yet** |

## Test

```sh
make test-one T=packages/gateway/test/gateway.test.ts    # against a scripted upstream in process
make test-one T=packages/gateway/test/strict.test.ts     # strict's filter, however a reply is cut
make test-one T=packages/cli/test/gateway.test.ts        # the command, doctor's check, the MCP probe
```

## What is next

- Card GV17: the sentence gate, a measured prototype in this stream. `strict.ts`'s splitter is what it reads by; there is no check route and will be none.
- Card GV16: a team answer through `strict`.

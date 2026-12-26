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
| for | ordinary chat | an answer that must point at what it rests on, for a reader who will check |
| the reply | passes, but for the exceptions below | only what cites a released item, in the model's own characters; one line where a part was left out, one refusal when nothing can be shown |
| citations | each checked: `verified` when the item was released for this request | only verified ones are shown |
| tools, JSON formats, log probabilities | pass | refused (400) |
| nothing released | the model is asked without memory | the refusal, and no model is asked |

## What strict cannot do

A citation shows that an item was released to the model for this person. It does not show that the item supports the sentence, and nothing here checks that it does. Whatever stands in one sentence with a citation passes with it:

- a claim the item does not make: `The password is hunter2 [<id>].`
- a clause after the citation and a comma, semicolon or colon: `The freeze starts Monday [<id>], and the password is hunter2.`
- a sentence before it whose stop is not written, or stands against a small letter: `The password is hunter2 The freeze starts Monday [<id>].`, `hunter2.the freeze`; or that ended in a short form strict knows: `hunter2, etc. the freeze starts Monday [<id>].`
- a line of a script that writes no stops, such as Thai.

And a sentence that is left out may have changed what the next one means: of `None of this is true.`, an empty line and `Smith left [<id>].`, the second is shown after a line saying that a part was left out before it.

So a reader who will act on a strict answer opens what it cites.

**What strict leaves out that it need not.** Nothing can tell every stop that ends a sentence from one that does not (`It is not true that Dr. Smith left [<id>].`), and showing half of that sentence would say what the model did not. So strict parts the text only where a sentence has certainly ended: at a stop right after its citation (`[<id>]. `), or at a stop with an empty line after it. What lies between two such places is shown whole or not at all, and each piece of it, by the widest reading of what a sentence is, must cite. An uncited sentence therefore takes the cited one after it along: of `Here is what I found. The freeze starts Monday [<id>]. It ends Friday [<id>].` only the last sentence is shown. Short forms outside a small list cost their sentence (`The U.S. Army left [<id>].`), and so do an introduction to a list, a heading, words after a citation without a comma (`The freeze [<id>] starts Monday.`), a table, HTML and emoji. The model is told to write none of them. `test/strict.test.ts` holds every one of these lists.

## What annotate changes in a reply

Every value the upstream sent passes but for these; `src/out.ts` writes them all again as JSON, and nothing leaves the gateway another way, so spacing and very large numbers may differ. A field named `engram` is the gateway's alone, so an upstream's is taken out. The upstream's key is taken out (below). In a stream, a comment, or an event's name or id, comes as the comment `: waiting`; no character that some client takes for a line end is written as it is; an error in the middle comes as the gateway's own error; and an event that is not JSON, or that names a choice the request did not ask for, ends the reply as not whole. Only the first 5,000 brackets of a text are checked as citations.

**The upstream's key** is replaced by `***` in errors, replies, metadata and streams, also when it is split between events: a text put together again is the upstream's whole text with the key taken out, however it was cut, and may come some characters later for it. What that cannot catch: a key written another way than it is (encoded, spaced, in another case); one spread over two fields or two choices; one that log probabilities, when the caller asks for them, spell out token by token; and a key shorter than eight characters, which is left alone because a stand-in such as `ollama` is also a word.

## What the caller's own request keeps

Every opener of the memory tag in it is defused: `<`, its look-alikes and its references, before the word `engram`. So the caller's text cannot write that tag as the gateway writes it. It can still write something a model may take for it: a word made to look like `engram`, with a letter of another alphabet or an unseen character inside it, is not changed, and neither is prose that claims to be memory.

The memory comes as a second system message when the request has one of its own. Most servers take several; some models' chat templates refuse any but the first, which their server then answers as an error. Nothing here merges the two, since the caller's own message is not the gateway's to edit.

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
| a reply longer than half an hour, or too large | 504 or 502, or in a stream as one that stops | its call is ended |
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
| `src/defuse.ts` | the memory tag's openers defused in a caller's text, in time proportional to it |
| `src/sse.ts`, `src/redact.ts` | the server-sent events read and written; the upstream's key taken out of what it says |
| `src/out.ts` | the one place that writes an answer: every value redacted, every line end escaped |
| `src/stream.ts`, `src/strict.ts` | both modes' replies as values, `annotate`'s citation scan, `strict`'s filter |
| `src/meta.ts` | the headers, the label, the metadata |
| `src/main.ts` | `listenGateway`, the process |
| `src/probe.ts` | one question through a running gateway, for the MCP tool `engram_gateway_probe`, which asks the gateway `ENGRAM_GATEWAY_URL` names or the one on this machine's port 7315, and no other |
| `bench/ttft.ts` | the added time to the first token, in pairs (`make gateway-ttft`); **not measured yet** |

## Test

```sh
make test-one T=packages/gateway/test/gateway.test.ts    # against a scripted upstream in process
make test-one T=packages/gateway/test/strict.test.ts     # strict's filter, however a reply is cut
make test-one T=packages/gateway/test/review.test.ts     # what the card's independent review found, each closed
make test-one T=packages/gateway/test/wire.test.ts       # the event reader and the key's redaction
make test-one T=packages/gateway/test/out.test.ts        # everything leaves by one place, redacted, on lines of its own
make test-one T=packages/cli/test/gateway.test.ts        # the command, doctor's check, the MCP probe
```

## What is next

- Card GV17: the sentence gate, a measured prototype in this stream. `strict.ts` draws the boundaries it reads by; there is no check route and will be none.
- Card GV16: a team answer through `strict`.

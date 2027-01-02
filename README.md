<p align="center"><img src="docs/brand/engram-banner.svg" alt="Engram, a control plane for agent memory" width="100%"></p>

# Engram

**Engram Govern is a memory guardrail for the AI assistant a team shares.** Before a model is asked, Govern decides in code which of the team's memories this person may be told, hands over only those, and records why.

A shared assistant is useful because it remembers what the whole team told it. That is also the risk: the memory that answers one person's question may hold another team's salaries, a revoked document or a private note. Telling the model to keep quiet leaves the decision to the model. Govern takes the decision before the model sees anything.

- **One call before the model.** `engram guard`, `POST /guard` and the MCP tool `memory_guard` take a question and who is asking, and return the few memories that person may be told, each with the rule that let it through.
- **Rules in a file, decided by code.** A policy says who may write to a scope (a person, role, team or organisation), who may read it and, where it is set, which level and category of sensitive content each group is cleared for, and for what purpose. No model takes part in a decision.
- **A record of every decision.** Each read and write is one event in a hash-chained log, with its reason. A context is released only after its event is saved.
- **Your store stays as it is.** Engram sits above a folder of Markdown files, a Letta memory repository or an MCP memory file (and, in the experiments only, Mem0), and keeps its own log in SQLite or Postgres.

Engram is a graduation project at Egypt University of Informatics, with a thesis attached. Govern is the product; the two earlier products on the same plane, Twin and Distill, are frozen and get no new features ([what is kept](docs/frozen.md)).

<p align="center"><img src="docs/design/tui-video.svg" alt="A recorded engram tui session, about 42 seconds: Home, a read and its explanation, the item page, the command palette, a policy test, log verify, and quit with the commands the session ran" width="100%"></p>

<p align="center"><sub>The terminal interface, recorded by <code>make tui-video</code> on a fixture workspace. The log's random digests are shown as fixed stand-ins.</sub></p>

## Contents

- [Try it in five minutes](#try-it-in-five-minutes)
- [What is shown, and what is not](#what-is-shown-and-what-is-not)
- [Ways in](#ways-in)
- [How it fits together](#how-it-fits-together)
- [Research](#research)
- [Finding your way around](#finding-your-way-around)
- [Contributing](#contributing)
- [Licence](#licence)

## Try it in five minutes

You need Node 24 or later, [pnpm](https://pnpm.io) 10, [uv](https://docs.astral.sh/uv/) and git. No Docker and no model key; after the install, everything here runs offline. On Windows, use Git Bash for every command on this page.

```sh
git clone <this repository> engram && cd engram
pnpm install && uv sync
alias engram="node '$PWD/packages/cli/bin/engram.mjs'"
```

Make a folder beside the clone to play in, and let Alice write something for the payments team:

```sh
mkdir ../engram-try && cd ../engram-try && mkdir memory
engram write --db engram.db --root memory --owner alice --as person:alice --member team:payments \
  --scope team:payments --class semantic --content "The deploy key rotates every 90 days."
```

Sam is on that team and asks a question. This is the call an assistant makes before it answers:

```sh
engram guard "when does the deploy key rotate?" --db engram.db --root memory --owner alice \
  --as person:sam --member team:payments
```

It prints, among other lines:

```
1 item returned, 0 filtered

1. 01a2b1e9-...  semantic  team:payments
   score 2.5666 = term:deploy 0.3333 + term:key 0.3333 + confidence 0.9000 + recency 1.0000
   admitted by preset.medium/read/person
   > The deploy key rotates every 90 days.
```

The guard matches the question word by word, leaving out common words such as "when" and "the". `engram read` is for looking up a word or two: over a folder it wants every word you type, so ask questions of the guard. (`--retrieval store` has the guard search the folder that way too, as it did before.)

Bob is not on the team. The same question, as Bob:

```sh
engram guard "when does the deploy key rotate?" --db engram.db --root memory --owner alice \
  --as person:bob
```

```
0 items returned, 0 filtered
```

Bob is told nothing, and nothing in the answer says that something was held back. He cannot write there either:

```sh
engram write --db engram.db --root memory --owner alice --as person:bob \
  --scope team:payments --class semantic --content "The deploy key never rotates."
```

This prints `deny`, the rule `engram/write/membership` and the reason, exits 1 and stores nothing. Every one of these decisions is in the log: `engram log verify --db engram.db` checks its chain and answers UNSIGNED (exit 3), which means every link holds but no signed checkpoint covers the log yet.

Here `--as` and `--member` are taken at your word, since the command runs on your own machine. A served Engram checks who is asking, with API keys or a token issuer ([how](docs/decisions/0042-verified-actors.md)).

**Look around.** The same workspace in the terminal interface, as Alice with her team. Press `r`, then enter, then `y` to agree to the read, and the memory is there; esc goes back and `q` quits:

```sh
engram tui --db engram.db --root memory --owner alice \
  --as person:alice --member person:alice --member team:payments
```

**A folder you already have.** Engram knows nothing of a folder's Markdown files until a read takes them in, as private memories of the owner you name; until then the guard finds nothing in them. With your own folder in place of `~/notes`:

```sh
engram read --db notes.db --root ~/notes --owner alice
```

## What is shown, and what is not

Every claim here is in the [claims ledger](docs/research/claims.md), with the kind of evidence behind it and the wording it allows. **No experiment has run on a real model yet.** What follows was measured with no model, by tests on the real code or on a synthetic benchmark of one invented organisation. It says what reaches a model's context, and nothing about what a model would then say. The benchmark's labels are its own rules', and no person has read them one by one; a model reader, whose answers one member approved as they stand, would restrict 27 of 192 sampled facts and 20 of 73 clearance cells less than the benchmark does, pay most of all ([the audit](docs/research/team-memory-audit.md)).

| What Govern does | How it was checked |
|---|---|
| A memory stays within its scope and grants | no leak in 10,026 probes through the command line, HTTP, MCP, pi and the terminal interface, by people outside the scope, with an expired grant, no longer members or granted only a part, with no clearances set ([result](research/results/h1-leakage.json)) |
| Sensitive items stay with those cleared for them, by level and category | a property test on SQLite and Postgres ([test](packages/core/test/property/clearance.test.ts)); on the benchmark, 23 of 375 clearance probes were answered with clearance on, each because the asker owns the item, and 361 with it off ([result](research/results/gv-ablations.json)) |
| People get what they may have | the guard returned 1,690 of the 1,709 facts its askers may be given, at 20 items a call; a row-level policy per scope and a metadata filter, which know nothing of grants, returned 717 each ([result](research/results/gv-rls-baseline.json)). A full row-level policy did as well: see below |
| A deadline costs answers, never a check | a property test: every item returned under a deadline is one the same call admits without it ([test](packages/core/test/property/deadline.test.ts)) |
| The guard does the same work whether hidden items exist or not | a property test over its statements, rows and hashes ([test](packages/core/test/property/timing-parity.test.ts)); this counts work, not time, and [the exceptions are named](docs/features.md#the-guard-what-may-be-told-before-a-model-is-asked) |
| A change to one entry of the log is noticed | a property test over edits, deletions, reorderings and cuts ([test](packages/core/test/property/chain.test.ts)); a cut, or a log rewritten whole, is noticed only against a signed checkpoint kept outside the database |

**What goes against it**, from the same benchmark ([one mechanism off at a time](research/results/gv-ablations.json), at 10 items a call; [beside Postgres row-level security](research/results/gv-rls-baseline.json), at 20; what counts as restricted is the benchmark's own word, stricter than the audit's reader in the places said above):

- **Copies get through.** When a restricted fact was copied into a place the asker may read, the guard gave the copy on 136 of 138 probes at 10 items and on 138 of 138 at 20. A copy does not take its original's label; card GV11 is open for that.
- **Listeners count only when they are named.** `--audience` tells the guard who else will see the answer, and it then releases only what each of them may be told. The benchmark was asked without naming anyone, and what naming them changes there is not measured. Asked so, where someone present may not have the fact, the guard gave it on 182 of 187 probes at 10 items and on 187 of 187 at 20. The two simpler baselines gave 92 of those 187, not because they think of the listener but because the other 95 reach their asker through a grant, which they lack.
- **Clearance never keeps an owner from their own item**; they still need the scope or a grant; those are the 23 clearance probes above.
- **Postgres alone can do as well, and here did better.** A full row-level security policy, written as an exploratory comparison, returned the same 1,690 permitted facts and never held a forbidden item where the guard did not. Counting any forbidden item in the context, whatever was asked, the guard held one on 50.8 per cent of questions, and on 143 of the 3,344 questions only the guard held one. Over all questions that is 46.5 per cent against 50.8, too close to tell apart; on questions about forbidden facts, on those a purpose rules out and on reworded ones the policy is clearly lower, by 13, 33 and 12 points. The whole difference is our owner rule, by a count added after the first results were read. What Postgres leaves you to build is the explanation and the record of each decision.
- **A plain metadata filter withholds as much overall.** Over all facts that should be withheld, the guard and the filter gave out about as many: they are level, 348 and 345 of 1,371.
- **Facts spread over several items** came back whole on 57 of 138 questions, against 60 for each simpler baseline, too close to tell apart.

**Not measured yet:** how fast the guard is (its table waits for a quiet machine; the plane before its indexes missed three of the four cells of an earlier budget), how much time the gateway adds before the first word, how it behaves over a long run of heavy load, and anything a real model does with what it is given. **Open today:** anyone who may update an item can state a lower label, and people who were not cleared for the item can then be given it; and an item written in place of another takes no label from it (cards GV61 and GV11). **Not built yet:** a command, an assistant's tool or a page that labels a single item (a program can, over the HTTP API, and so can an item file given to `engram write --file`; otherwise a label comes from the policy's default for a kind of place and a class of memory), a check on the sentences a model writes, and a model that proposes labels. Storage on a cloud service is answered by the design and by tests on this machine, and by a live cloud run only if a backlog card is done.

## Ways in

| You have | Use |
|---|---|
| An agent harness (Claude Code, Codex, Cursor, VS Code, Gemini CLI, Devin, opencode, Claude Desktop) | `engram mcp install`, below: it adds the MCP server (92 tools), the Engram skill and a few standing rules |
| Your own application | the HTTP API: `engram serve`; or [`@engram/ai-sdk`](packages/ai-sdk/README.md) for the Vercel AI SDK, and [`@engram/kit`](packages/kit/README.md) for another framework, both of which can call the guard before every model call |
| A client that speaks OpenAI's chat completions | [`engram gateway`](packages/gateway/README.md): point the client's base URL at it, and each question is guarded before your model is asked. It answers for what was released to the model, not for what the reply says |
| Your own retriever | pass the ids it found to the guard (`--candidate`, `candidates`): it returns those the asker may read, in your order |
| A browser | the Govern console, below |
| A terminal | `engram tui`, every command in one screen, or the plain [`engram` command](packages/cli/README.md) |
| [pi](https://pi.dev) | the reference harness: [install pi](packages/pi-package/README.md), then run `pi` in the clone and the Engram package loads. Only in pi does Engram also withhold memory that reached the model another way |

**Claude Code on the workspace above.** Run this in `engram-try`; `--project` is the folder you open in Claude Code. Without `--db`, `--root` and the memberships, the assistant would open an empty log in your home folder instead.

```sh
mkdir ../my-project
engram mcp install claude-code --project ../my-project --db "$PWD/engram.db" --root "$PWD/memory" --owner alice \
  --as person:alice --member person:alice --member team:payments
```

`--print` shows what it would write and writes nothing. `--hook` also blocks shell commands and file tools from reaching the store directly, on Claude Code and Codex ([more](packages/mcp/README.md)).

**The Govern console in a browser.** Build it once in the clone with `make ui` (it needs GNU make), then, in `engram-try`:

```sh
engram serve --db engram.db --root memory --owner alice --insecure-loopback \
  --as person:alice --member person:alice --member team:payments
```

Open `http://127.0.0.1:7313/`. `--insecure-loopback` takes callers at their word, on this machine only. Without it, or credentials (`--keys`, `--issuer`), the server refuses to start.

Outside pi the guarantee is weaker: Engram filters what its own calls return, and does not govern what a harness already holds in its context ([why](docs/decisions/0022-other-harnesses-through-mcp.md)). Serving a team is in [`docs/serving.md`](docs/serving.md), on Postgres in [`docs/postgres.md`](docs/postgres.md). Every feature, one by one, is in [`docs/features.md`](docs/features.md).

## How it fits together

```
 Harnesses and apps    pi     Claude Code, Codex and other MCP clients     your app     a person
                        \                      |                              |            /
 Surfaces               extension         MCP server, hooks             HTTP, SDK    CLI, TUI, console
                        \                      |                              |            /
 Engram plane           packages/core: policy, guard, clearance, approvals, the hash-chained log, explain
                                                        |
 Adapters               packages/adapters: files, Mem0, Letta, mcp-memory
                                                        |
 Stores                 unchanged
```

Every rule lives in `packages/core`; the surfaces only call it, so they all decide alike. The plane never calls a model. The full design is [`docs/architecture.md`](docs/architecture.md).

## Research

The thesis asks what enforcing memory rules in code costs, compared with asking the model to follow them. Its five questions and how each will be answered were written down before any run, in the [pre-registration](docs/research/preregistration.md). The runs on real models are planned for 1 to 14 February 2027 under a 150-dollar ceiling ([ADR 0054](docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md)); until then no claim about a real model's behaviour is shown.

A result counts only if a script regenerates it from a committed config ([manifest](research/results/MANIFEST.md); `make test-repro` checks every one). The [results register](docs/research/results.md) explains each, [`docs/research/deck-facts.md`](docs/research/deck-facts.md) lists what may be said of Govern and where it comes from, and [`docs/research/positioning.md`](docs/research/positioning.md) sets Engram beside related work.

## Finding your way around

| path | what |
|---|---|
| [`docs/features.md`](docs/features.md) | every feature, with its command and its limits |
| [`CHANGELOG.md`](CHANGELOG.md) | what was merged, newest first |
| [`docs/architecture.md`](docs/architecture.md), [`docs/decisions/`](docs/decisions/README.md) | the design, and why each choice was made |
| [`docs/glossary.md`](docs/glossary.md) | the terms: guard, clearance, scope, grant and the rest |
| [`docs/compliance/`](docs/compliance/README.md) | which test backs which governance claim, and the law or standard it bears on; evidence, not a certification, and the ISO and SOC 2 numbers have not been checked against the texts |
| [`packages/core`](packages/core/README.md), [`packages/adapters`](packages/adapters/README.md) | the plane, and one adapter per store |
| [`packages/cli`](packages/cli/README.md), [`packages/server`](packages/server/README.md), [`packages/mcp`](packages/mcp/README.md), [`packages/ui`](packages/ui/README.md) | the command and terminal interface, the HTTP API, the MCP server and hooks, the Govern console |
| [`packages/kit`](packages/kit/README.md), [`packages/ai-sdk`](packages/ai-sdk/README.md), [`packages/pi-extension`](packages/pi-extension/README.md) | adapters for agent frameworks and for pi |
| [`packages/bench`](packages/bench/README.md), [`packages/runner`](packages/runner/README.md), [`research/`](research/README.md) | benchmarks, the experiment runner, and the analysis and results |
| [`AGENTS.md`](AGENTS.md) | the operating manual: the full layout, every command and every rule |

## Contributing

Read [`AGENTS.md`](AGENTS.md) first; its rules bind people and coding agents alike. Work is cut into task cards under [`docs/tasks/`](docs/tasks/), one card to a pull request, tests first ([`docs/conventions/testing.md`](docs/conventions/testing.md)), and every step leaves an entry in [`docs/log/`](docs/log/) ([`docs/conventions/documentation.md`](docs/conventions/documentation.md)). Before a pull request, run `make lint`, `make lint-docs`, `make test` and the card's own acceptance command.

## Licence

The code is under the Apache License 2.0 ([`LICENSE`](LICENSE)), apart from packages that declare another licence, today `packages/twin-agpl` (AGPL-3.0). [`NOTICE`](NOTICE) carries the notices copied code requires, [`docs/absorbed.md`](docs/absorbed.md) lists every copy or port, and [`docs/deps.md`](docs/deps.md) every dependency. Benchmark data keeps its own licence (`packages/bench/PINS.md`). The licence of the thesis text is not decided yet.

The thesis methods chapter states that implementation used coding agents under the conventions in `AGENTS.md`, that experiment code and analysis were hand-reviewed, and that every generated component carries tests.

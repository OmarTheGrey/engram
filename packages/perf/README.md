# @engram/perf

The speed card's own package ([docs/tasks/GV59.md](../../docs/tasks/GV59.md)): the list of everything Engram does, with the budget each thing is held to, what its cost is expected to grow with and how to run it (part a), and the harness that times it (part b, `src/run/`). Back to the [root README](../../README.md).

```sh
make speed LIST=1                      # counts per surface and class, then every entry
make speed LIST=1 SURFACE=cli          # one surface; CLASS=whole one budget class
make speed LIST=1 ENTRY="cli/read"     # one entry
make speed LIST=1 JSON=1               # the same as data
make speed ENTRY="cli/read"            # one entry timed, at the middle size
make speed ESTIMATE=1                  # how long the reduced baseline would take
make speed                             # it: resumable, into .engram/speed/reduced.jsonl
```

## How the list is made

`src/sources.ts` reads what each surface already goes by, and `src/spec/` says of each thing what the source does not. `src/inventory.ts` joins the two by name. A thing with no annotation, or an annotation whose thing is gone, stops the list and is named, so nothing added later is left out in silence.

| surface | read from |
|---|---|
| `cli` | `REGISTRY`, and `MCP_HARNESSES` for the installers; the other spellings are found by running every word that begins a command's name |
| `hook` | the registry's hook commands, and the words `hook.ts` compares its first argument with |
| `http` | `ROUTES`, and every handler and piece of middleware given to the `app` of the three servers |
| `mcp` | the MCP server's own table of request handlers, its answers to `tools/list`, `resources/list` and `prompts/list`, and condition C7's list with each of its three flags |
| `tui` | `offered()`, the key table `KEYS`, and the button ids in each screen's source |
| `console` | `CONSOLE_PAGES`, `FROZEN_PAGES`, and every element with a handler in `packages/ui/src` |
| `pi` | what the extension registers on a stand-in for pi, and the package's commands and handlers from its source |
| `kit`, `ai-sdk` | the methods of what `createKit` and `engramMemory` return |
| `store` | the exports of `@engram/adapters` that make or seal an adapter, and the operations each one's file gives it |
| `plane` | the methods of the `Plane` interface |
| `task` | every interval, `.every`, file watch and timeout that sets itself again of a product package, and every call inside the workspace's `open` |
| `process` | the registry's commands that run until they are stopped |
| `make` | the Makefile's targets |

Sources read from a syntax tree go through TypeScript 5.9's parser (`src/scan.ts`).

## What stays by hand, and what a scan cannot see

The names above are read. These lists are kept by hand, and a new thing of their kind is missed until someone adds it:

- the other paths through one thing (an entry's `#variant`): a guard under a key, a batch or an audience, a hook's kinds of call. A new option of a command stops the list until it is in `src/spec/options.ts`, which asks whoever adds it whether it is another path; nothing asks that of a new field of a route's body or a new argument of a tool;
- the other ways a session or a server is held (`WAYS` in `src/spec/tools.ts`, `src/spec/servers.ts`): over HTTP, over a server, under non-interference;
- the forms of the help, and the few pages an address opens that no page list names;
- what a terminal sends that is no key: typing, the wheel, a click, a resize (`src/spec/screens.ts`);
- the work beside a call that nothing repeats and `open` does not call: an export, a batch's flush, the terminal's log check;
- each process's start and stop, and the Makefile's targets that cannot be run for a timing.

A scan reads calls by their form. It does not see a handler, a timer or a control made by a helper under another name, a loop that waits in other ways, work a dependency starts, or a step behind the call `open` makes. Part f's audit looks for those surface by surface.

## An entry

`id`, `surface`, `class` (a row of the card's budget table, `src/budgets.ts`), `inputs`, `sizes`, `backends`, `stores`, `frozen` (Twin and Distill: listed and measured, ranked apart, never worked on), `run`, `answer`, `server`, `env`, `fresh`, `before`, `log`, `refused`, `source`. `src/entry.ts` says what each is.

- `inputs` is what the cost is expected to grow with. It does not decide what is measured: whatever opens a log is measured at every size, so growth nobody expected is seen.
- `run` is a command line, a request, an MCP call, keys, a page and a selector, a server's start or stop, a call in process, or a Makefile target. One that cannot be run by itself says why and names the entry measured in its place.
- `answer` is what a right answer holds at least: what it says, how many there are, which events the log gains, or that the screen changes. One that is empty says why that is what it is asked for. `src/judge.ts` compares; a harness refuses to time an answer it finds wrong.
- `server` is the server the entry is asked of, its whole command line and what it says once it is ready. A log's writer lease lets one server write it at a time, so a harness stops one before it starts the next.
- `fresh` says one run uses up what it needs, so each sample wants the world as it was prepared, put back in the same place: a store's folder at another path is another store, and the first read of it adopts every file.
- A terminal entry's `group` is its action. Every entry is timed and one a group is ranked, at its worst screen.

## The world

An example names what it acts on by a word such as `$item` or `$read`. `prepareWorld` (`src/world.ts`) makes them all through Engram's own surfaces, on an empty log or on one a harness has filled first; `WORLD` says what each is. `prepareCall` (`src/calls.ts`) opens what a call in process needs and hands back the call alone.

The world has API keys, a signed token and its issuer's public keys, made when it is prepared and used by no one else: never print or commit one. `startUpstream` (`src/upstream.ts`) is the scripted model a gateway stands in front of, on loopback.

A process runs in the world's own environment: set `HOME`, `USERPROFILE` and `CODEX_HOME` to folders of the world (`$home`, `$home/.codex`), beside `World.env`, or a command reads and writes the home of whoever runs the harness.

## The harness

[docs/speed.md](../../docs/speed.md) says how a time is taken and holds the baseline. The files of `src/run/`:

| file | what it does |
|---|---|
| `seeded.ts`, `prepared.ts` | the worlds: filled by card GV2's loader, prepared by `src/world.ts`, kept in the system's temporary folder and put back in the same place |
| `plan.ts`, `enough.ts` | which cells a run has, in which parts, and how many samples each is given |
| `harness.ts` | a run: its parts in order, each cell written as it is done, and what other processes used meanwhile |
| `bench.ts` | commands, routes, tools, calls and servers; `terminal.ts` keys, with `scout.ts`; `console.ts` pages; `partitions.ts` the guard by partitions |
| `meter.ts`, `probe.mjs`, `profile.ts` | a process's cost from outside it, its counts from inside, and where its time went |
| `refusals.ts`, `lock.ts` | what is a refusal on a screen or a page, and the work folder's one run and its removal |
| `samples.ts`, `stats.ts`, `say.ts`, `estimate.ts` | the samples file, what may be said of its numbers, one cell in words, and how long a plan takes |

An entry added to the list is timed with no more work. A new kind of `run` needs a driver.

A pass that only asks whether every cell can be timed, each once at the smallest size, is `node packages/perf/scripts/speed.ts --quick --size small`: worth it before a long run. `make speed EVERY=1 SIZE=small` does the same for every key, page and control, where a plan times one key a group.

A press or an act that was refused changes the screen as one that worked does, so what it says is looked at too (`refusals.ts`): an API answer of 4xx, 5xx or a deny, the page's own alert, the terminal's mark of a failure or an exit that is not 0, a last line that says the key could not do its work, a letter a field took. An entry whose right answer shows such a mark says so (`Answer.fails`). A new control or key that writes an item is added to `src/spec/stores.ts`, or it is run with no store and refused.

One run at a time has the work folder, `engram-speed` in the system's temporary folder: `run.lock` in it names the process. The folder stays, about 4 GB once the middle worlds are made, with the keys made for them; `make speed CLEAN=1` removes it when all in it is the harness's.

## Tests

```sh
pnpm exec vitest run --project @engram/perf
```

`test/inventory.test.ts` plants a command, a route, a tool, a page and a Plane method, and some twenty smaller things, each into the source the list reads, and takes some away. `test/run.test.ts` asks every example that needs no browser and no terminal, of the server or the session it names, and holds the answer to its entry. `test/tui-1.test.ts` to `tui-3.test.ts` press every key, button, wheel and click on the screen it names. `test/stores.test.ts` runs each command and route in a workspace with no store; `test/postgres.test.ts` prepares the world on Postgres, on logs that hold something already. `test/e2e/speed-list.e2e.test.ts`, at the repository's root and part of `make test-e2e`, opens every page and acts on every control in Chromium. Nothing of these is timed. `test/stats.test.ts` holds what is said of samples to made-up ones, and `test/harness.test.ts` runs the harness itself on a few entries of each surface, on the smallest world.

No product package may depend on this one.

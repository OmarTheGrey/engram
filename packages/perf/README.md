# @engram/perf

The speed card's own package ([docs/tasks/GV59.md](../../docs/tasks/GV59.md)). Today it holds part a: the list of everything Engram does, with the budget each thing is held to, what its cost is expected to grow with, and how to run it. The timed run is part b and is not built. Back to the [root README](../../README.md).

```sh
make speed LIST=1                      # counts per surface and class, then every entry
make speed LIST=1 SURFACE=cli          # one surface; CLASS=whole one budget class
make speed LIST=1 ENTRY="cli/read"     # one entry
make speed LIST=1 JSON=1               # the same as data
```

## How the list is made

`src/sources.ts` reads what each surface already goes by, and `src/spec/` says of each thing what the source does not. `src/inventory.ts` joins the two by name. A thing with no annotation, or an annotation whose thing is gone, stops the list and is named, so nothing added later is left out in silence.

| surface | read from |
|---|---|
| `cli` | `REGISTRY`, and `MCP_HARNESSES` for the installers; the other spellings are found by running every word that begins a command's name |
| `hook` | the registry's hook commands, and the words `hook.ts` compares its first argument with |
| `http` | `ROUTES`, and every `app.get`, `app.post`, `app.on`, `app.all` and `app.notFound` of the three servers' apps |
| `mcp` | the MCP server's own answers to `tools/list`, `resources/list` and `prompts/list`, and condition C7's list with each of its three flags |
| `tui` | `offered()`, the key table `KEYS`, and the button ids in each screen's source |
| `console` | `CONSOLE_PAGES`, `FROZEN_PAGES`, and every element with a handler in `packages/ui/src` |
| `pi` | what the extension registers on a stand-in for pi, and the package's commands and handlers from its source |
| `kit`, `ai-sdk` | the methods of what `createKit` and `engramMemory` return |
| `store` | the exports of `@engram/adapters` that make or seal an adapter, and the operations each one's file gives it |
| `plane` | the methods of the `Plane` interface |
| `task` | every `setInterval` of a product package, and the work at an open that no timer starts |
| `process` | the registry's commands that run until they are stopped |
| `make` | the Makefile's targets |

Sources read from a syntax tree go through TypeScript 5.9's parser (`src/scan.ts`); nothing is a list kept by hand beside its source.

## An entry

`id`, `surface`, `class` (a row of the card's budget table, `src/budgets.ts`), `inputs`, `sizes`, `backends`, `stores`, `frozen` (Twin and Distill: listed and measured, never worked on), `run`, `fresh`, `before`, `log`, `refused`, `source`. `src/entry.ts` says what each is.

- `inputs` is what the cost is expected to grow with. It does not decide what is measured: whatever opens a log is measured at every size, so growth nobody expected is seen.
- `run` is a command line, a request, an MCP call, keys, a page and a selector, a server's start or stop, a call in process, or a Makefile target. One that cannot be run by itself says why and names the entry measured in its place.
- `fresh` says one run uses up what it needs, so each sample wants its own copy of the world.

## The world

An example names what it acts on by a word such as `$item` or `$read`. `prepareWorld` (`src/world.ts`) makes them all through Engram's own surfaces, on an empty log or on one a harness has filled first; `WORLD` says what each is. `prepareCall` (`src/calls.ts`) opens what a call in process needs and hands back the call alone.

## Tests

```sh
pnpm exec vitest run --project @engram/perf
```

`test/inventory.test.ts` plants a command, a route, a tool, a page and a Plane method, and a dozen smaller things, each into the source the list reads, and takes some away. `test/run.test.ts` runs every example that needs no browser and no terminal and looks at the answer; `test/stores.test.ts` runs each command and route in a workspace with no store; `test/postgres.test.ts` prepares the world on Postgres, on logs that hold something already. Nothing here is timed.

No product package may depend on this one.

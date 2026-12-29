# ADR 0075: The built form of the CLI, and the hook's short path

Status: accepted, 2026-12-28, by the orchestrating session under the lead's instruction of 2026-12-03, after one review and its fixes; the lead may overturn it
Deciders: drafted by the session building card GV59c
Supersedes: nothing. ADR 0014 gains an amendment (who records a block, and the short path).

## Context

Every start of Engram loaded about 1,200 source files, and the hook about 1,650 before every tool call an agent makes. Loading was nearly the whole time: a guard's own work is some tens of milliseconds, and its command took 1.4 s on a machine at 80 per cent load. Node strips the types of each file, resolves each import and compiles each module, one at a time.

Card GV59 asks for 0.5 s for a command and for a server's first answer, and for the hook 150 ms over Node's own start. It forbids an always-running helper without the lead's word (rule 8), a cache that keeps a person's words (rule 7), and any difference in what is answered (rule 9).

## Decision

1. **The source stays what is written, and a built form stands beside it.** `pnpm run bundle` (`packages/cli/scripts/bundle.ts`, rolldown) builds `src/start.ts` and all it reaches into some sixty minified modules with source maps, in about a second. `pnpm install` runs it too, so a clone and an install are enough. When it cannot be built the install still succeeds and the source runs. Nothing built is committed.
2. **One launcher chooses at each start, by looking.** `packages/cli/bin/engram.mjs` runs the built form when each file it was made from is as it was and each of its own files is whole, and the source otherwise. `dist/built.json` names both, with size and sha256, and the sources with their times too. A source with another time is read and hashed, since a checkout touches files it does not change; `engram doctor` says how many a start reads again, and the next `pnpm run bundle` notes their times. Of the built files, the hook's thirteen are hashed at each start of a hook; for a command each one's size is looked at, since hashing all sixty would double the cost, and `engram doctor` hashes them. What pnpm installed is told by its own record, `node_modules/.pnpm/lock.yaml`. A built form that passes and does not begin is followed by the source. A person at a terminal is told on stderr why a start is slow; a harness, a pipe or a script is not written to.
   A build never writes into a folder that has a name: it is written beside, renamed, and named in `dist/built.json` last, so one stopped at any point leaves the build before it as it was. One that is whole and current is left alone.
3. **The hook's part is current by itself.** The hook as a harness starts it needs about twenty source files, and only those (with the packages' entry points and the lock) must be unchanged for it to run built. Work elsewhere in the source does not slow it down.
4. **The installers name the launcher.** `engram hook install` and `engram mcp install` write `bin/engram.mjs`, which decides at each start, so an entry never has to be written again. `src/main.ts`, which older entries name, starts the same launcher; it costs the time Node takes to load its type stripper, about 20 ms. Both names are recognised as the installer's own and replaced.
5. **What is built behaves as the source because a module is told where its source is.** Every file Engram reads beside itself (a preset, the skill, a prompt, the console) is then the checkout's own, not a copy. The Postgres worker is built as an entry of its own. Mem0 is not bundled, since it reaches a native module by its place on the disk.
6. **Node's compile cache is on for the built form's commands and servers**, in the build's own folder, and is removed with it. It saves about 45 ms a start. For the hook's few files it saved nothing, so the hook has none. It holds what Node makes of the program's files. A test writes and reads distinctive words through the built form and finds them nowhere under `dist/`.
7. **The hook's short path is the check itself, run where the harness waits.** The watching process asks core's own check over the same scope first. If that check ends and finds nothing, the call goes on, and no second process is started. It may ask the disk only of paths that surely answer: on Windows the drives this process was itself read from (by real path, so not one mapped to another machine), on Linux the mounts the kernel's table gives a local file system, elsewhere none. It has a small budget. A question it may not ask, a budget it would pass, an input or a flag it does not understand, an error in it, a check that cannot be loaded, and any call it finds to be a bypass go to the full hook, as before.
   **Silence is never what a failure leaves.** A harness lets a call go on when its hook says nothing. So the process that decides says in so many words that a call goes on, and the watching one refuses the call when it says nothing; and the launcher refuses it, in the form a harness reads, when the program ends without having answered: a file of either form that cannot be loaded, an error nobody caught, an early exit. Only the launcher itself has nothing under it, as `src/main.ts` had not.
8. **The process that decides a block records it.** There were three processes for a blocked call: the watch, the decider and the recorder. The decider now says the block first, with what to answer if its record is lost, and then opens the log itself; the watch waits five seconds for the record, as the decider did, answers as soon as it is said, and leaves the decider to finish. What is left of a blocked call is two starts of Node, loading the plane, and one commit that waits for the disk (`full` durability), which on a busy disk is the longest part and is not given up.
9. **No resident helper.** The hook meets its budget without one.

## Alternatives considered

- **Import on use alone, no bundle.** Done as well, and enough for the hook and the help text (19 and 11 files). A command that calls the plane still loads 866 files, and takes about five times as long to start as the built form.
- **Commit the bundle.** No build after a clone, but a generated file of several megabytes in every pull request, and one that could disagree with the source it stands beside.
- **Build it again when it is stale, at a command's start.** The build takes under a second, so it would pay for itself at once. It was left out: a command would then write into the checkout, two could build at once, and a half-made edit would be built under a hook. It can be added in the launcher alone.
- **Trust the build's age or the commit.** Cheaper than looking at 404 sources and 60 built files (15 to 19 ms at the median on a busy machine; 8 to 9 for the hook's own), and wrong for an uncommitted edit.
- **A start-up snapshot of Node's, for the hook.** Built and timed: about 25 ms faster of some 125 on a busy machine. Node warns that starting a process from one is not verified, and the hook does that for every call it cannot prove harmless. The file is 6 MB, tied to one Node binary, and wants a flag in each installed entry.
- **A small set of rules for the short path** (a list of harmless commands). It would be a second policy, which would drift from the first.
- **Let the short path say a block.** It runs the same check, so it could, and a blocked call would save about 60 ms. The card allows it only what it can prove harmless.
- **A resident helper.** Not needed (rule 8).

## Consequences

- A change to a source file makes every command but the hook start from source until `pnpm run bundle` or `pnpm install` is run. The answer is the same and the start is slower.
- The build that was just replaced and the five newest others stay on the disk, some 20 MB each, since a server started from one may still load a part of it. One older than those, still running, may then fail to load a part it had not used.
- `node_modules` edited by hand is not noticed. Neither is a source changed so that its size and time stay the same, nor, by a command's start, a built file damaged so that its size stays the same: `engram doctor` notices that one.
- Every program of `packages/cli`, the build's among them, is refused to an agent's shell as `engram` itself is; a new one with no route in core's no-bypass fails `packages/cli/test/entries.test.ts`.
- The gates run the source, and `packages/cli/test/built.test.ts` holds a fresh build to it: 26 commands over one life of a log, the MCP tools and a call, four HTTP answers and the hook, compared word for word but for ids and times.
- What each start loads is held by counts, which no busy machine changes.
- macOS always takes the full hook, since nothing there says which mounts are local without asking them.
- `rolldown` is a development dependency of `packages/cli`; the version was already installed, for vitest.
- Changing a decision here needs a new ADR that supersedes this one and a `decision` log entry.

## Sources

- `docs/tasks/GV59.md`, part c and the nine rules; `docs/decisions/0014-no-bypass.md`, the amendment of card GV65
- `packages/cli/bin/`, `packages/cli/scripts/bundle.ts`, `packages/cli/src/hook-short.ts`, `packages/core/src/no-bypass/local.ts`
- Node 24's documentation of `module.enableCompileCache` and of start-up snapshots; rolldown 1.2.14

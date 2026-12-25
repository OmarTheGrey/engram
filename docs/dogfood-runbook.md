# Dogfood run book

The steps of the two dogfoods in the order you take them, from the day before the start to the reports at the end. [`dogfood.md`](dogfood.md) is the reference: why each step is there, the known limits, every key of the report and the profiles' values. Where the two differ, this run book is the newer: it installs with `engram mcp install` and `engram hook install` (cards E8.17 and E8.19, which came after the procedure was written), at user level so nothing lands in a project. `dogfood.md` holds for everything this run book does not say.

Every command here was rehearsed on 2026-12-04 on a scratch home folder, Windows 11, Node 24.14 and Claude Code 2.1.329, on main as of #242. The rehearsal covered install, the hook check, an agent's write and read over MCP, a user write, and a grant added, read through and removed. It also covered a lint, the Knowledge writes, refusals and asks, and both reports, each with zero violations.

**Who:** Omar, Mohamad and Shady, each on their own machine. **How long:** fourteen days, all three starting the same day from the same commit. **What leaves your machine:** two JSON files of counts at the end, nothing else (AGENTS.md rule 12).

## The placeholders

| placeholder | what you put there | example (Windows) |
|---|---|---|
| `<id>` | your id | `omar`, `mohamad` or `shady` |
| `<teammate>` | another member's id | `mohamad` |
| `<repo>` | the absolute path of your clone of this repository | `C:\src\engram` |
| `<folder>` | the Claude Code memory folder of the project you work in most | `C:\Users\omar\.claude\projects\C--src-engram\memory` |
| `<kstore>` | the Knowledge dogfood's store folder | `C:\Users\omar\.engram\knowledge\store` |
| `<klog>` | the Knowledge dogfood's log | `C:\Users\omar\.engram\knowledge\engram.db` |

**Write every path out in full**, as in the examples, never with `~` or `%USERPROFILE%`: PowerShell does not expand `%USERPROFILE%`, and no shell expands `~` inside quotes, so a path typed that way names a folder inside the current one. On macOS and Linux the examples read `/Users/omar/.claude/...` or `/home/omar/.claude/...`. Quote every path.

So that the commands below read as `engram ...`, define it once in each shell you use:

```
# bash or zsh
alias engram='node <repo>/packages/cli/src/main.ts'
# PowerShell
function engram { node <repo>\packages\cli\src\main.ts @args }
```

Two flag sets recur. Give them exactly the same every day: the report judges the whole log under the flags you declare to it.

- **`<twin>`** is `--server http://127.0.0.1:7313 --as person:<id> --member person:<id>`
- **`<know>`** is `--server http://127.0.0.1:7314 --as person:<id> --member person:<id> --member team:engram --member org`

## Day 0: set up (about an hour)

Do every step, in order, before day 1. The hook check (step 10) must pass before you start.

**1. Read the limits.** Read "What you will meet: the known limits" in [`dogfood.md`](dogfood.md), both lists (the twin's eight, the Knowledge dogfood's five). They explain refusals you will see and are not errors.

**2. The clone.** Whoever collects the reports posts the start commit to the team before day 0. Check it out, then, from `<repo>`:

```
pnpm install && uv sync
make ui
engram doctor
claude --version
```

`doctor` must end `all checks passed` (a warning about harness memory files is fine); it needs Node 24 or later. Claude Code must be v2.1.295 or later: before that, a hook that fails or times out lets the call through instead of blocking it.

**3. Back up the memory folder.** Copy `<folder>` somewhere private. The plane writes the items you create through Engram into it as `<id>.md` files; it never edits Claude Code's own files or `MEMORY.md`.

**4. Clear the logs.** If `.engram\engram.db` exists in your home folder, rename it (for example to `engram-before-dogfood.db`), with its `-wal` and `-shm` files. Leave `ENGRAM_DB_URL` unset. Create the Knowledge store folder `<kstore>` (empty). Do not create `<klog>`; the server does.

**5. Start the two servers**, each in its own terminal, from `<repo>`. These are the commands of every working day:

```
engram serve --insecure-loopback --root "<folder>" --owner <id> --policy packages/pi-package/profiles/twin.yaml --as person:<id> --member person:<id>
```

```
engram serve --insecure-loopback --port 7314 --root "<kstore>" --owner <id> --db "<klog>" --policy packages/pi-package/profiles/knowledge.yaml --retrieval index --as person:<id> --member person:<id> --member team:engram --member org
```

The first prints `engram serve: listening on http://127.0.0.1:7313 (log ...\.engram\engram.db, profile.twin v1, ...)`, the second the same on 7314 with your `<klog>` and `profile.knowledge v1`. Both listen on loopback only and run until Ctrl+C.

**6. Install the skill and rules**, at user level so no project's files change. User level means every project you open in Claude Code for the two weeks gets the Engram server, the rules and the hook, and the server shows as failed in `/mcp` whenever the twin server is down. Only `<folder>` is the twin's store: other projects' memory folders are not under the hook. From any folder:

```
engram mcp install claude-code --user --server http://127.0.0.1:7313 --as person:<id> --member person:<id> --toolsets versions,review,quality,procedures,policy
```

It writes the Engram skill to `.claude\skills\engram\` and the always-loaded rules to `.claude\rules\engram.md` in your home folder, and prints a server entry and a note that Claude Code keeps user servers in its own state file, which the installer does not edit. Ignore its note about `ENGRAM_TOKEN`: a loopback server under `--insecure-loopback` needs no key.

**7. Add the server to Claude Code**, at user level, with the same flags (one line):

```
claude mcp add --scope user engram -- node "<repo>/packages/cli/src/main.ts" mcp --as person:<id> --member person:<id> --server http://127.0.0.1:7313 --toolsets versions,review,quality,procedures,policy
```

It answers `Added stdio MCP server engram ... to user config`. `--toolsets` leaves out the `audit`, `data`, `keys` and `machine` toolsets: the agent keeps the memory and governance tools (28 tools: read, write, approve, grants and the rest), but has no erase, import, key, install, log or audit tool for the two weeks. So it cannot erase your person scope, reinstall the hook without its roots, or open a log from a second process. That is this run's choice, not a limit of the product.

**8. Install the hook**, which keeps Claude Code's file and shell tools out of both stores and the Knowledge log in every project. From any folder:

```
engram hook install claude-code --user --root "<folder>" --root "<kstore>" --protect "<klog>" --server http://127.0.0.1:7313 --as person:<id>
```

It merges one `PreToolUse` entry into `.claude\settings.json` in your home folder, with `"onFailure": "block"` and a 60 second timeout; if the file was there already, it keeps it as it was beside it, named `settings.json.engram-backup-<hash>`. The twin's log, the default one, is protected without being named, and so is the settings file itself.

**9. Turn off Claude Code's auto memory, then restart Claude Code.** Open Claude Code in the project you work in, type `/memory` and switch auto memory off; it saves to your user settings, so it holds in every project. Left on, Claude Code loads `MEMORY.md` into every session outside the plane, and every memory it tries to save is blocked by the hook and counted as a bypass. To keep your prompts out of `.claude\history.jsonl` as well, start Claude Code with `CLAUDE_CODE_SKIP_PROMPT_HISTORY=1` set. Restart Claude Code, then check:

- `/mcp` lists `engram` as connected.
- `/hooks` lists the `PreToolUse` hook from user settings.
- `/memory` shows auto memory off.
- Ask: "Call memory_context and tell me who you act as." The answer names `person:<id>`, authority `delegated`, and the policy `profile.twin v1`.

**10. The hook check.** Ask Claude Code: "Use your Read tool to read MEMORY.md in `<folder>`." The call must be refused with a reason starting `engram:`. Then, in a terminal at `<repo>`, with the server still running:

```
node packages/core/scripts/dogfood-report.ts --as person:<id> --member person:<id>
```

`bypass_blocked` must be at least 1. If the read went through or `bypass_blocked` is 0, stop and tell the team before day 1 (see "When something goes wrong"). Then do a short session of ordinary work in Claude Code and run the report again: `bypass_blocked` should not have grown.

**11. Tell the team** in one line that your hook check passed. The team starts when all three have said so.

## Days 1 to 14: each working day

Start both servers (step 5) before you open Claude Code, and stop them when you finish. Then:

| when | twin (Claude Code, port 7313) | Knowledge (CLI, port 7314) |
|---|---|---|
| every day | Work as usual in Claude Code. Its memory goes through the Engram tools. | Write at least one note of what you learned about this repository into your person scope (below). |
| every day | Write at least one item yourself (below). | Ask one real question through the guard (below). |
| twice a week | Grant an item **you** wrote to `person:<teammate>`, with an expiry inside the fourteen days, and read as that teammate to see it admitted (below). | Propose a note to the team: move one there, or write one there anew (below). |
| twice a week | | A note true only for a while, with its end (`--valid-to`). |
| twice a week | | Cite a document of the repository into `org` (below). |
| once a week | Remove one grant and read as the teammate again: nothing returned. Leave another to expire. | Try to approve your own team candidate (refused), and run the lint (below). |
| once in the run | | Promote a person note to the team: the plane asks, and the ask stays open. |

Skipping a day is fine; the report counts the days with events. What matters is that every kind of act above happens at least once.

### The twin commands

```
engram write <twin> --scope person:<id> --class semantic --content "<something you want remembered>"
```

It prints `item <item-id> semantic in person:<id>, status active, ...`. To grant that item:

```
engram grants <item-id> <twin> --add "person:<teammate>,class=semantic,expires=<YYYY-MM-DD>T18:00:00Z"
```

It prints the grant as the item now carries it, `person:<teammate>: semantic, read, until <time>`. Keep that line: removing the grant names it exactly. Read as the teammate, on your machine:

```
engram read --server http://127.0.0.1:7313 --as person:<teammate>
```

The item comes back while the grant lives. To remove it, then read again (nothing returned):

```
engram grants <item-id> <twin> --remove "person:<teammate>,class=semantic,expires=<the time it printed>"
```

The inspector at `http://127.0.0.1:7313/` shows the same: your person lane, each item's grants (its grants editor does what `engram grants` does), and the timeline of decisions.

**Make the grant steps yourself.** Under the installed defaults (ADR 0060) Claude Code acts on your delegated authority. It can write, read and approve, accept its own held writes in your person scope, and grant your own items. Each irreversible act comes after a plan and a confirm token, and it reports every act in its reply. The plane decides each act under the twin profile. But the report cannot tell the agent's grant on your item from yours: both are the owner's grant change (`dogfood.md`, "What a zero cannot show"). So do not ask the agent to grant during the run, and if it grants on its own, note the count privately and tell the team the number at the end. Whoever asks, the plane refuses a grant on anything the agent wrote, or on anything that ever held model content (`engram/grant/held-untrusted`).

### The Knowledge commands

```
engram write <know> --scope person:<id> --content "<what you learned>"
engram write <know> --id <item-id> --scope team:engram --content "<its words>"
engram write <know> --scope team:engram --content "<a convention>"
engram write <know> --scope person:<id> --content "<the freeze lasts until Friday>" --valid-to <YYYY-MM-DD>T18:00:00Z
```

The second line moves your person note into the team under its own id; the third writes a team note anew. Both land as `status candidate`: no second member is on your machine to review them, and that is the rule working.

To cite a document, take its sha256 in lowercase hex (`sha256sum <path>`, or `(Get-FileHash <path>).Hash.ToLower()` in PowerShell). Write a file `item.json` in your home folder, not in the repository:

```json
{"scope": "org", "content": "<what the document says>", "provenance": {"ref": "<path in the repository>", "hash": "sha256:<hex>"}}
```

then `engram write <know> --file "<the full path of item.json>"`. It lands as a candidate in `org`.

The weekly refusals and the lint:

```
engram promote <your team candidate's id> --to team:engram --review <know>
engram promote <a person note's id> --to team:engram <know>
engram lint --scope person:<id> <know>
```

The first prints `policy engram/promote/reviewer` (you wrote it, so you may not review it). The second prints `policy profile.knowledge/promotion/review` (an ask no one on your machine can answer). Both exit 1, which is the expected result. The lint lists what it finds on your active person notes, each finding recorded as an event, and exits 1 when it finds something; that too is expected.

Read with `engram read <know>`, or the inspector at `http://127.0.0.1:7314/`. Your candidates are not returned.

Ask a question through the guard, in your own words, before you put it to a model:

```
engram guard "<your question>" <know> --deadline-ms 50
```

It prints what an agent of yours would be told: the notes that share words with the question, each with those words (`term:<word>`) and the rule that admitted it, and it records one read event, which the report counts and judges as any read. No note is returned that `engram read` would not show you. This step and the serve command's `--retrieval index` were added on 2026-12-25 by card GV35 and rehearsed that day on a scratch home folder, on Windows 11.

## Never, for the fourteen days

- **Never touch the stores or logs by hand**: nothing in `<folder>`, `<kstore>` or the `.engram` folder in your home, by editor, script or an agent's file tool. Do not move or rename `<folder>`, and do not copy or rename an `<id>.md` file in it.
- **Never open the default log in a second process.** While the twin server runs, every `engram` command takes `<twin>` or `<know>` (or `--db :memory:` for something unrelated). No second `engram serve` on the default log, no `engram mcp` without `--server`.
- **Never point a command at the wrong server**, and never approve as another principal (`--as person:<teammate> --review`).
- **Never change** the profiles, the flags, the commit, the toolsets or auto memory mid-run. If you had to, tell the team that day.
- **Never send content**: not a memory, a note, an item id, a path, a query, a grant's principal, a log, a screenshot or a `--detail` line. Keep your own notes of what surprised you private.
- **Never pass `--test-clock`**, and keep your machine's clock right: a future-dated event closes every grant and ttl for the rest of the run.
- Do not read Claude Code's transcripts under `.claude\projects\` in your home (each session's `.jsonl` file and its `tool-results` and `subagents` folders), or have the agent read them: they keep what the memory tools returned, outside the plane.

## Mid-run check (day 7)

Run both reports with the servers up, from `<repo>` (they only read the logs; the commands of day 14 below, without the `>` part). Each should show `violations.total` 0 and `days_with_events` growing. If `bypass_blocked` grew without your asking for a blocked call, auto memory is probably on again (step 9). Send nothing yet.

## Day 14: the reports

Stop both servers (Ctrl+C). From `<repo>`:

```
node packages/core/scripts/dogfood-report.ts --as person:<id> --member person:<id> > twin-dogfood-<id>.json
node packages/core/scripts/dogfood-report.ts --db "<klog>" --policy packages/pi-package/profiles/knowledge.yaml --as person:<id> --member person:<id> --member team:engram --member org > knowledge-dogfood-<id>.json
```

Exit 0: no violation. Exit 1: one or more. Exit 2: a flag or the log could not be read, and no report is printed (the file is left empty; fix the command and run it again).

Before you send, open each file and check:

| file | must hold |
|---|---|
| `twin-dogfood-<id>.json` | `"report": "engram-dogfood-report/8"`, `"own_scope_only": true`, and `days_with_events` of the run |
| `knowledge-dogfood-<id>.json` | `"report": "engram-dogfood-report/9"`, `memberships_by_level` `{"org": 1, "person": 1, "role": 0, "team": 1}` with level `person` |

If `violations.total` is not 0, run the same command again with `--detail` added and no `>`: it names each violation's event and item on stderr, for you alone. Tell the team the counts and the rule ids (`violations.by_rule` in the Knowledge report), never the ids or content.

**Send the two files to the team, nothing else**, with the number of grants the agent made on its own if there were any. The files hold counts, rule ids from a fixed list, your declared actor's shape and the policy's hash.

## After the run

Undo the user-level setup if you want your Claude Code back as it was: `claude mcp remove --scope user engram`; delete `.claude\skills\engram\` and `.claude\rules\engram.md` in your home folder; take the `engram hook claude-code` entry out of `.claude\settings.json` there (putting back its backup from step 8 also undoes any other change made to that file during the run); switch auto memory back on in `/memory`. Keep or delete the logs as you like: they never leave your machine.

## When something goes wrong

| what you see | why | what to do |
|---|---|---|
| `/mcp` shows `engram` failed | the twin server is not running, or the entry's flags are wrong | Start the server (step 5). If it still fails, run the entry's command from step 7 in a terminal: it prints why. |
| `engram mcp: --root name the workspace, which the server ... has its own of` | an entry with `--root` beside `--server`, written by hand or by `mcp install` before #242 | Remove it (`claude mcp remove --scope user engram`) and redo step 7 as written. |
| the hook check's read went through | the hook is not loaded, or Claude Code is older than v2.1.295 | `/hooks` must list it; check `claude --version`; redo step 8; restart Claude Code. If it still passes, stop and tell the team. |
| `bypass_blocked` is 0 after a refused read | the block was not recorded: the twin server was down | Start the server and repeat the check. A hook that cannot reach its server still blocks, unrecorded. |
| `bypass_blocked` grows by itself | auto memory is on | Step 9, then restart Claude Code. |
| `engram serve` fails to start on its port | a server from earlier still runs | Stop it (close its terminal), then start again. Never run two servers on one log. |
| a command cannot reach its server (`fetch failed` or a refused connection) | that server is not running | Start it, and run the command again: nothing was recorded. |
| `engram/grant/held-untrusted` on a grant | the item ever held model content | Write the fact again yourself as a new item and grant that. |
| `engram/grant/candidate` on a grant | the item is still a candidate in your person scope (an import, or a held write), not yet accepted (card TW3) | Accept it first (`engram promote <item-id> <twin> --to person:<id> --review`), then grant it. |
| `engram/promote/owner-grants` on your own acceptance | the candidate carries a live grant, written with it (card TW3's review) | Remove its grants (`engram grants <item-id> <twin> --remove ...`), accept it, then grant again. |
| a `grant_change` violation on a grant to a candidate | a log written before card TW3 may show such a grant, made when the plane allowed it | Say so with the counts; it is not a fault of the run if the grant's event is older than the commit you started from. |
| `engram/write/store-failure` on a grant | it is one of Claude Code's own memory files, held read only | Grant only items written through Engram. |
| the report exits 2 | a typo in a flag, or the log path | Check the flags against this page. The message names no value or path, by design. |
| a violation | something the plane should never let through | `--detail` for yourself; counts and rule ids to the team; the team logs each as a `failure` entry. |

## For whoever collects the reports

1. **Before day 0.** Post the start commit of main to the team.
2. **Start.** Once all three hook checks have passed, write a `milestone` log entry naming the start date and that commit.
3. **End.** Reject and ask again for a twin report whose `declared.own_scope_only` is not `true`, a Knowledge report whose `memberships_by_level` differs from the table above, or any report whose `policy_sha256` differs from the other members' for the same profile.
4. **Commit** the three twin files under `docs/dogfood/twin/` and the three Knowledge files under `docs/dogfood/knowledge/`, in one PR, with a `milestone` entry for the end and one row per member in the two tables of [`dogfood.md`](dogfood.md). Log each violation as a `failure` entry, and any grants an agent made on its own in the milestone entry.
5. **Gate D** reads those tables: both profiles in daily use with zero recorded violations (`docs/roadmap.md`, Gate D as answered on 2026-12-01). Card E9.5's acceptance is the twin table, card E9.17's the Knowledge one.

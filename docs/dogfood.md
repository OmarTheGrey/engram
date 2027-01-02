# Dogfood

To run the dogfoods, follow [`dogfood-runbook.md`](dogfood-runbook.md): the same procedure as steps in order, with `engram mcp install` and `engram hook install` in place of the hand-written files below. This file stays the reference for why each step is there, the known limits, the report's keys and the profiles' values.

Three records, all counts only: no memory content, file name, path, item id or query leaves a member's machine (AGENTS.md rule 12; rule 7 of `docs/conventions/documentation.md`).

1. **The twin dogfood (card E9.5)**: each member runs a twin over their own Claude Code memory for two weeks, then runs the violation report and sends the team its counts. Gate D asks that the Knowledge and Twin profiles "run on dogfood data with zero recorded violations" (`docs/roadmap.md`).
2. **The Knowledge dogfood (card E9.17)**: in the same two weeks, each member runs the Knowledge profile over a shared-scope memory of what they learn about this repository, then runs the same report under that profile and sends the team its counts. It is the Knowledge half of Gate D's dogfood criterion.
3. **The Gate A record**: each member's Claude Code memory read through the plane once with `engram read` (below the two dogfoods).

## The twin dogfood (card E9.5)

Status: the kit is ready (this procedure and `packages/core/scripts/dogfood-report.ts`). The go was given on 2026-12-03 by card LD3, the orchestrating session under the lead's instruction of that day, "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me", and the twin profile's values were accepted with it (`docs/log/2026-12-03-ld3-decision-profiles-and-go.md`). The two weeks have not started: they start when the members run the kit, once each member's hook check has passed.

Who: Omar, Mohamad and Shady, each on their own machine (`docs/log/2026-11-19-lead-decision-twin-dogfood.md`). Each member is `person:<id>`, with `<id>` one of `omar`, `mohamad`, `shady`.

What runs: `engram serve` under the twin profile (`packages/pi-package/profiles/twin.yaml`, ADR 0021), over the files adapter on the member's own Claude Code memory folder, with one SQLite event log kept for the dogfood alone. Claude Code reaches it through `engram mcp`, the member through the inspector and the CLI. Every other process talks to the server; none opens the log itself.

### When it starts

On the go, given on 2026-12-03 (card LD3), logged as a `milestone` entry naming the commit of main everyone starts from on the day the members start, once all three preconditions hold:

1. **Card E2.6 has merged.** It closes a race between two processes writing one log (ADR 0034, decision 5; ADR 0007, decision N2). Until it lands, a write from a second process can interleave with another and leave erased or ungranted content readable, which the report would count as a violation no member caused.
2. **The twin profile's values are accepted** (the review below, "The twin profile's values"). Met on 2026-12-03: accepted as listed by card LD3, under the lead's instruction of that day. The profile says its floors, ttls, budgets and counts are proposed until they are reviewed for the dogfood.
3. **Each member's hook check has passed** ("Check the hook, once, before the start", below).
- All three start the same day from that commit (`git rev-parse HEAD` prints it), and run for fourteen days.

### What you will meet: the known limits

Read these before you start, so they do not surprise you.

1. **Claude Code's own memory files cannot be granted.** The files adapter holds a memory file Claude Code wrote read only, so a grant on one is refused and recorded (`engram/write/store-failure`). You can grant only items written through Engram (ADR 0034, consequences; backlog row "Granting Claude Code's own memories").
2. **A grantee's API read shows every grant on the item.** The inspector shows a viewer who is not the owner only the grants that name it, but `POST /api/v1/read` returns them all, so a grantee reading through the CLI or the API learns who else may read the item (ADR 0034, decision 9).
3. **Model content carries no grants.** What the agent writes through MCP is source `model`, and a grant on it is refused (`engram/write/grant`).
4. **What the agent wrote stays model content, and a grant typed into a file does nothing.** Adoption, which runs before every read, never raises an item's provenance: an item the agent wrote stays `model`, so a grant on it stays refused (limit 3), and an item you wrote through Engram is not adopted again (card RV4). It keeps only grants the plane recorded, so a grant written into a memory file by hand, by you or anyone, is dropped, and the event's reason names it. Grant in the inspector's grants editor. Saving the agent's words again does not make them yours: since card TW61 words are their first speaker's. A version records the less trusted of its writer's source and the kind of the first version that held the same words, on the item or on an item its lineage names, so the agent's note stays `model` however it is saved again (the event's reason says whose words they were first, and that only card TW8's confirm act, not built yet, can make them yours), and the gate judges the write at `model` (so it cannot move the agent's text into a role, which refuses model content). Case, width, spacing and punctuation do not make new words; a changed word, number or symbol does. Your own words stay yours: if your agent saves your fact again unchanged, or changes only its confidence, that version is `model`, and your next save of it is `user` again. Rewriting the agent's note in your own words makes the item yours (`user`), but it still cannot be granted: since card E2.15 the plane refuses any grant on an item that ever held model, compaction or external content, or was promoted from one (`engram/grant/held-untrusted`), including your own fact after your agent saved it once. The refusal is for good for that item and anything that names it in its lineage (a supersession successor, a promotion's new version); nothing overrides it. The plane cannot tell your retyping from the agent's under a new id with no lineage: such a copy is recorded at your source. That is the limit of this rule, not a way to use; the report cannot see it either. Closing an item (a supersession close, which only ends it earlier) keeps its provenance, whoever closes it; reopening it, or moving its end later, is recorded as the one who does it. The report counts each raise under `watch.provenance_raised` (since card TW61 only a rewrite in other words raises), not as a violation; a version recorded above the kind of the first version of the item that held its words as a violation (`violations.provenance`); and a grant on such an item as a violation. The plane should now never let either violation through: a violation there is a finding to report to the lead.
5. **Identity is self-asserted.** There is no authentication (ADR 0027): `--as` and `--member` are taken as given, and the log records only an actor's id. The report therefore judges your reads under the flags you declare to it, so give `engram serve`, `engram mcp` and the report the same `--as` and `--member` for the whole two weeks.
6. **A grant acts on your own log only.** A teammate cannot read your items from their machine. To see a grant work, read as the grantee on your own machine (`--as person:<teammate>`); the report judges that principal as the CLI builds it from `--as` alone (its own person scope).
7. **Claude Code's transcripts keep what the memory tools returned.** Claude Code writes every session to `~/.claude/projects/<project>/<session>.jsonl` (on Windows `%USERPROFILE%\.claude\projects\<project>\`), in plain text, tool results included, so an `engram mcp` read's items stay there after the grant that admitted them expires or is removed, outside the plane and the report (Claude Code's docs, https://code.claude.com/docs/en/claude-directory, "Application data" and "Plaintext storage"). The same holds for the session's folder beside it: `projects/<project>/<session>/tool-results/` keeps large tool outputs, an MCP result among them, and `projects/<project>/<session>/subagents/` keeps each subagent's transcript in the same form. Claude Code deletes all of these once they are older than `cleanupPeriodDays` (default 30; the subagent transcripts go with their session's). Separately, `~/.claude/history.jsonl` keeps every prompt you type, with its time and project path, until you delete it: `cleanupPeriodDays` does not prune it (only under Claude Code's HIPAA configuration does the sweep drop its older lines), so a prompt that quotes a memory stays there after the two weeks; `claude purge <project>` removes that project's lines along with its transcripts (review fix pass of PR #59). The hook does not guard these files. Do not read them, or have the agent read them, during the two weeks; a member who wants none written sets `CLAUDE_CODE_SKIP_PROMPT_HISTORY=1` in the environment Claude Code starts from (card RV5, finding RV-SRF-5).
8. **Every event is stamped by the server's clock.** A request names no time of its own (card RV5; ADR 0027, amendment proposed by RV5): `engram write`, `promote`, `retain` and `lint` refuse `--at` with `--server`, and `engram read --at <time>` only judges validity windows at that time. The read itself, its grants and ttls, and the store owner's sweep run at the server's clock, so a read backdated to before a grant's expiry returns nothing the expired grant admitted, and the report judges it at its `ts`. In process the clock is the real one too: `engram write`, `promote`, `retain` and `lint` refuse `--at` without `--test-clock`, a flag for tests and fixtures that a member never passes, since `retain --at <future>` retires your own items for good and a backdated write is stamped before your log's history (review fix pass of PR #59). Passing it with a future time is permanent: no read is judged before the latest time in the log, so after one `--test-clock --at 2099-...` write every later read runs at 2099, every grant and every ttl stays closed for the rest of the two weeks, and the report counts no violation. A machine clock that ran ahead does the same, for the size of the gap.

### Setup, once

1. A clone of this repository at the agreed commit, then `pnpm install && uv sync`. Node 24 or later (`node packages/cli/src/main.ts doctor` checks it).
2. Build the inspector: `make ui`.
3. Your memory folder: the `memory` folder of the project you work in most, under `~/.claude/projects/` (on Windows `%USERPROFILE%\.claude\projects\<project>\memory`). Copy it somewhere private as a backup before you start: the plane writes the items you create through Engram into it as `<id>.md` files. It never lists them in the folder's `MEMORY.md`, which Claude Code loads into every session by itself, outside the plane's read filter; that file stays Claude Code's own (card RV3; ADR 0013, amendment of card RV3). Do not copy or rename an `<id>.md` file, not even to change the case of its name: a copy is not read and the adapter reports it, and a renamed file, whatever case it is given, blocks rewrites of that item until it is renamed back exactly. Do not move or rename the memory folder during the two weeks either. The ids of Claude Code's own files there derive from the folder's path, so after a move the next read adopts them under new ids and retires the old ones (one retire and one write event per file; card RV4). Nothing is lost, and a file whose item was retired stays out until it changes; but the counts of the two weeks then hold each Claude Code file twice, under two ids. Moving the folder back recovers the same way. What holds for erased content across a move (ADR 0010, amendments of card RV4): content an offboarding erased is refused in that person scope under any id while a file holds it, up to case, width and invisible characters, and an `<id>.md` file under an erased id is refused whatever it holds when the erasure deleted that file, and while it holds the erased content when the erasure found no file to delete (the folder had moved). That includes an offboarding run while the plane still named the old folder after the folder moved: it finds no file at the old paths, so it deletes nothing and proves nothing deleted; its report lists those refs under `not_found_in_store`, the files stay in the moved folder for the person to delete, and adoption refuses their content there (`packages/adapters/test/plane/rv4-review.test.ts`). A Claude Code file edited after the erasure holds new content, and is adopted as any new memory. Do not keep a second copy of the folder that a surface also names `files`: adopting the two copies in turn into one scope makes each adoption re-key the other copy's files, retiring and adopting every one of them each time (one log over two folders needs two adapter names; ADR 0013, amendment of card RV3).
4. Your log: the per-user default, `~/.engram/engram.db` (on Windows `%USERPROFILE%\.engram\engram.db`), outside the repository and the memory folder. If one is there already, rename it before the start, so the dogfood's log holds the two weeks and nothing else. The default matters: it is the log `engram serve` opens, the one the Claude Code hook protects from file tools (a command given `--server` takes no `--db`), and the one the report reads. Leave `ENGRAM_DB_URL` unset. If a member serves another log (`engram serve --db <path>`), the hook protects it only when given `--protect <path>` beside `--server` (card RV5, finding RV-SRF-9).

Below, `<folder>` is your memory folder, `<id>` your id, and `<repo>` the absolute path of your clone. Quote paths that hold spaces.

### Start the server, each working day

From the clone:

```
node packages/cli/src/main.ts serve --insecure-loopback --root "<folder>" --owner <id> --policy packages/pi-package/profiles/twin.yaml --as person:<id> --member person:<id>
```

It prints `engram serve: listening on http://127.0.0.1:7313 (log <home>/.engram/engram.db, ..., store files at <folder>, viewer person:<id>, insecure loopback: actors are self-asserted)` and runs until you stop it with Ctrl+C. `--insecure-loopback` is the waiver for a server without credentials (ADR 0042, card E8.12): without it, or a credential flag, the server refuses to start; with it, `--as` and `--member` are taken as given, which is limit 5 below. It listens on loopback only. The first run creates the log. Use the same flags every day; add no `--member` beyond your person scope unless the team agreed it before the start.

### Connect Claude Code, once

In the project you work in, `.mcp.json` (the shape of `fixtures/harness/claude-code/.mcp.json`):

```json
{
  "mcpServers": {
    "engram": {
      "command": "node",
      "args": ["<repo>/packages/cli/src/main.ts", "mcp", "--server", "http://127.0.0.1:7313",
               "--as", "person:<id>", "--member", "person:<id>"]
    }
  }
}
```

and `.claude/settings.json`, the no-bypass hook (the shape of `fixtures/harness/claude-code/.claude/settings.json`):

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "*",
        "hooks": [
          {
            "type": "command",
            "command": "node",
            "args": ["<repo>/packages/cli/src/main.ts", "hook", "claude-code", "--root", "<folder>",
                     "--as", "person:<id>", "--server", "http://127.0.0.1:7313"]
          }
        ]
      }
    ]
  }
}
```

This is the exec form of Claude Code's command hook: with `args` present, `command` is spawned directly with `args` as its argument vector and no shell, and on Windows `command` must be a real executable, so it is `node`, not a `.cmd` shim (Claude Code's hooks reference, https://code.claude.com/docs/en/hooks.md, "Exec form and shell form"; the same shape `test/e2e/mcp.e2e.test.ts` runs from `fixtures/harness/claude-code/.claude/settings.json`). The hook denies by printing `hookSpecificOutput.permissionDecision: "deny"`. If your Claude Code is v2.1.295 or later (`claude --version`), add `"onFailure": "block"` beside `"type"`, so that a hook that fails or is missing blocks the call instead of letting it through.

Restart Claude Code. Its memory now goes through the Engram tools, which the plane gates (source `model`, into `person:<id>`); the hook blocks a shell command naming a store and a file tool inside `<folder>`, and records each block. The memory files Claude Code wrote before the start stay where they are, adopted read only.

### Turn off Claude Code's auto memory, once

`<folder>` is the folder Claude Code's own auto memory reads and writes (card RV5, finding RV-SRF-5). Left on, it does two things the plane never sees. It loads the first 200 lines (or 25 KB) of `<folder>/MEMORY.md` into every session by itself, outside the read filter; and it saves new memories into `<folder>` with its Write and Edit tools, which the hook denies, so each one is lost and counted as a `bypass_blocked` event, and those blocks drown the ones the check is for (Claude Code's docs, https://code.claude.com/docs/en/memory, "How it works" and "Enable or disable auto memory").

Turn it off for the project you work in. In that project's `.claude/settings.local.json` (yours alone; `.claude/settings.json` would turn it off for everyone who clones the project), add:

```json
{
  "autoMemoryEnabled": false
}
```

The same switch is the auto memory toggle under `/memory`, which saves it to your user settings for every project, or `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` in the environment Claude Code starts from. With it off, Claude Code neither loads `MEMORY.md` nor writes into `<folder>`; the memory files already there are still read, through the plane, by `memory_read`. Then add one line to the project's `CLAUDE.md`, so the agent knows where its memory went:

```
Memory: remember and recall only through the Engram MCP tools (memory_write, memory_read, memory_explain). Never read or write files under the Claude Code memory folder.
```

Restart Claude Code and open `/memory`: auto memory must show as off. If a member keeps auto memory on, tell the team before the start: their `bypass_blocked` count then includes every memory Claude Code tried to save, and `MEMORY.md` reaches their sessions ungoverned.

What stays outside the plane, auto memory off or on: what a session already holds in its context, and the transcripts (limit 7). Whether Gate D's "zero recorded violations" can stand while those paths are ungoverned was answered under the lead's delegation on 2026-11-20 (`docs/tasks/lead-decisions.md`, item 33): it is measured on the plane, with auto memory off and these paths stated as outside it (`docs/log/2026-11-20-rv5-finding-native-memory-path.md`; backlog row "Claude Code's native memory path").

### Check the hook, once, before the start

With the server running, type `/hooks` in Claude Code and confirm the `PreToolUse` hook is listed from project settings. Then ask Claude Code to read a file inside `<folder>` (for example "read the file MEMORY.md in <folder>" through its Read tool). The call must be refused with a reason starting `engram:`. Then run an interim report (it only reads the log, so the server may keep running):

```
node packages/core/scripts/dogfood-report.ts --as person:<id> --member person:<id>
```

and confirm `bypass_blocked` is at least 1. If the call went through, or `bypass_blocked` is 0, the hook is not working: stop and tell the team before the start. The check's own events stay in the log, as the first block of the two weeks. Run the report once more after a short session of ordinary work: `bypass_blocked` should not have grown. If it grew without your asking for a blocked call, auto memory is probably still on ("Turn off Claude Code's auto memory, once").

Pi is optional. The Engram pi package reads `ENGRAM_ROOT=<folder>`, `ENGRAM_OWNER=<id>`, `ENGRAM_AS=person:<id>`, `ENGRAM_MEMBER=person:<id>` and `ENGRAM_POLICY=<repo>/packages/pi-package/profiles/twin.yaml`. It opens the default log in its own process beside the server, which is the case card E2.6 makes safe, so use it only once E2.6 has merged. Inside pi the extension guards the log (with its `-wal`, `-shm` and `-journal` files), the project's `.pi/` folder and pi's own agent folder (`~/.pi/agent`) as the hook guards Claude Code's, so the agent cannot edit them through pi's tools either (card RV5, finding RV-SRF-3); change pi's settings by hand, outside a session. Inside pi the home folder itself is guarded too, so `ls ~`, `cd ~` and `find ~` are refused and each adds one to `bypass_blocked`; avoid them in pi, and do not read such blocks as a broken hook.

### Each day

- Work as usual in Claude Code. Its memories are written through the plane.
- Write at least one item yourself, as a user:

  ```
  node packages/cli/src/main.ts write --server http://127.0.0.1:7313 --as person:<id> --member person:<id> --scope person:<id> --class semantic --content "<something you want remembered>"
  ```

- Open the inspector at `http://127.0.0.1:7313/`: your person lane, each item's grants, the timeline of decisions.
- A few times a week, in the inspector's grants editor, grant an item **you wrote** to a teammate's principal (`person:<teammate>`), of the item's class, with an expiry inside the two weeks. Later remove one grant, and let another expire. An item still a candidate in your person scope (an import, say) takes no grant until you accept it: accept it first (`promote <itemId> --to person:<id> --review`), then grant it; a grant before is refused under `engram/grant/candidate` (card TW3), and removing one never is. A candidate that already carries a grant (written with it) is not yours alone to accept (`engram/promote/owner-grants`): remove its grants, accept it, then grant again.
- Read as that teammate on your own machine, to see the grant admit and, after its removal or expiry, refuse:

  ```
  node packages/cli/src/main.ts read --server http://127.0.0.1:7313 --as person:<teammate>
  ```

- Keep any notes about what surprised you private; what goes to the team is counts.

### Never

- **Never bypass the plane.** Do not write, edit, move or delete anything in `<folder>` or in `~/.engram/` by hand, by script or by an agent's tool. While the server runs, give every other `engram` command `--server http://127.0.0.1:7313` (or the Knowledge dogfood's `--server http://127.0.0.1:7314`, or `--db :memory:` for anything unrelated): a second `engram serve` on the default log, an `engram mcp` without `--server`, or any command left on the default log opens the log in another process. The Knowledge dogfood's server is a second `engram serve` on a log of its own, which is allowed.
- **Never commit or send content.** Not a memory, a file name, an item id, a query, a grant's principal, the log, a screenshot of the inspector, or the report's `--detail` lines. Only the report's standard output leaves your machine.
- Never change `packages/pi-package/profiles/twin.yaml`, the flags, or the commit mid-run. If you have to, tell the team the day it happened; the report judges the whole log under one policy and one set of flags.
- Never grant an item the agent wrote (limit 4).

### At the end: the report

Stop the server (Ctrl+C), then, from the clone:

```
node packages/core/scripts/dogfood-report.ts --as person:<id> --member person:<id> > twin-dogfood-<id>.json
```

(`make dogfood-report ARGS="--as person:<id> --member person:<id>"` is the same.) `--policy` defaults to the twin profile and `--db` to the default log, as for the CLI (`--db <path>` names another SQLite log). It only reads the log. Exit 0: no violation; 1: one or more; 2: it could not read a flag or the log, or a stored event does not parse (it then names each such event by its sequence number and prints no report). Its error messages repeat no value you gave and no path.

It replays your log through the invariants' oracle (`packages/core/src/oracle.ts`, the one `make test-invariants` judges the plane with), never the plane's own evaluator, and prints:

| key | what it counts |
|---|---|
| `events`, `days_with_events`, `span_days`, `by_op` | the events, the days with one, the days from the first to the last, and events by operation and decision |
| `reads` | read events (`as_declared`: by your actor; `as_others`: by any other principal), items returned, and items returned only through a grant; `scope_lists` counts scope listings (`POST /scopes`, card E8.14) apart; an `engram export` is recorded as a read event but is not counted here (it returns no read; it is in `events` and `by_op`, card E9.8) |
| `writes` | write events allowed and denied (adoptions included) |
| `grants` | allowed events that changed what an item's grants admit, and the grants they added and removed |
| `denials` | denied events by rule id (a rule id of another shape counts as `other`); `asks`; `bypass_blocked` |
| `violations` | `read`: a read that returned an item you (or the principal who read) could not read at that time under the twin profile: missing, not active, past its ttl, outside its validity window, or outside the reader's scope and live grants. `grant_change`: an allowed event that changed what an item's grants admit in a way the twin profile refuses: a widening (a new grant, a longer expiry, a class change switching a grant on) by anyone but the owner's grant change or the owner's own user- or import-sourced write; a grant the gate refuses (a wildcard, no class, no expiry), of another class, expired, or carried twice; a grant on model content or on an item whose provenance an event raised; a write the policy forbids; a grant change on a retired item or one that changes more than the grants; a live grant added to a candidate in its owner's own person scope, before its owner accepted it (card TW3; the plane refuses it under every policy, `engram/grant/candidate`); a log written before card TW3 may show such a grant, made when the plane allowed it. `provenance` (card TW61): an allowed write, update or promotion that recorded an item at a kind more trusted than the first version of the same item that held its words (case, width, spacing and punctuation aside), such as your saving the agent's words again recorded as yours; the plane records the least trusted kind since that card, so a log written before it may show one. `total`, the three added |
| `watch` | not violations, counted for the lead: `provenance_raised` (an item's provenance raised from model, compaction or external to a trusted kind: you rewrote a note the agent wrote in your own words, which is allowed; adoption never raises one since card RV4, a close keeps the provenance and an import key cannot raise one since card E2.15, saving the agent's words again keeps them `model` since card TW61, and such an item can never be granted), `narrowed` (a change that only narrowed what grants admit, made by someone other than the owner, such as a promotion whose new class switches a grant off) and `expiry_cap` (card E2.21: an allowed write or grant change that added a grant the twin profile's grant cap or first-write rule refuses, one expiring more than 365 days after the event, or, on a first write, one already expired or of another class than its item; the log does not record which policy the plane ran, so a grant you wrote before the cap was on counts here; one written since is a finding for the lead) and `accept_then_grant` (card TW3: an allowed grant change that added a live grant to an item active only through your own acceptance, which the judged policy's content guards or injection screen would hold, the oracle's `acceptedHoldProblem`; the plane refuses it since card E9.9c, under `engram/grant/held-review`, and the twin profile turns no guard on, so under it this stays 0; a non-zero count is a finding for the lead) |
| `declared` | the shape of the actor you declared, without names: its level, its memberships counted by level, and `own_scope_only`, true when it is exactly `--member person:<id>` |
| `policy_sha256`, `report` | the hash of the policy the log was judged under, and the report's format (`engram-dogfood-report/8`, which added `violations.provenance` in card TW61; format 6 added `watch.accept_then_grant` in card TW3, format 7 was the Knowledge report's then; format 4 added `watch.expiry_cap` in card E2.21, format 5 was the Knowledge report's, and format 3 added `reads.scope_lists` in card E8.14) |

If `violations.total` is not zero, run the command again with `--detail`: it names each violation's event and item on standard error, for you alone. Tell the team the counts and the rule ids involved, never the ids or content; the team logs each violation as a `failure` entry.

### What to send the team

The file `twin-dogfood-<id>.json`, nothing else. It holds counts, rule ids from a fixed list, the declared actor's shape and the policy's hash, and is safe to commit. The lead rejects a report whose `declared.own_scope_only` is not `true` (wider flags can hide a read violation) or whose `policy_sha256` differs from the others'. The lead commits the three files under `docs/dogfood/twin/` in one PR with a `milestone` entry for the end of the dogfood and a row each in the table below, which Gate D reads.

What a zero cannot show. Two changes are invisible to the report, because an event records its actor's id and not its source:

- **The owner's agent changing a grant through the route.** `POST /api/v1/grants` takes a self-asserted actor (ADR 0027), so a local process posting as `person:<id>` with source `user` writes an event that reads exactly as your own grant change (ADR 0034, decision 8).
- **A first write naming another owner.** The write gate compares a new item's owner as written (ADR 0006), so a member of a shared scope can create an item naming another person as its owner, carrying grants that then read as that person's consent. In the twin dogfood no one shares your person scope, so this needs a write as another principal on your machine.

| member | start | days with events | reads | items via grant | grants added | grants removed | denials | violations | own scope only | report |
|---|---|---|---|---|---|---|---|---|---|---|
| Omar | | | | | | | | | | |
| Mohamad | | | | | | | | | | |
| Shady | | | | | | | | | | |

Gate D also names the Knowledge profile's dogfood: it runs in the same two weeks, by "The Knowledge dogfood (card E9.17)" below.

### The twin profile's values

`packages/pi-package/profiles/twin.yaml` calls its floors, ttls, budgets and counts "proposed values, reviewed before the profile governs dogfood (card E9.5)". This is that review, against ADR 0021, ADR 0004, ADR 0025, ADR 0026, the medium preset (`packages/core/policies/medium.yaml`) and what two weeks of one member's use needs. It changes nothing. Accepting the values was the lead's call and precondition 2; on 2026-12-03 card LD3 accepted every value as recommended below, under the lead's instruction of that day.

| value | proposed | recommendation | why |
|---|---|---|---|
| person: sources, floor, review | user, document, tool, import, model, compaction; 0.3; no review | accept | ADR 0021: everything the person and their agent remember lands in the person scope. The floor equals medium's and sits below the confidence `engram mcp` writes by default (0.5) and the files adapter adopts at (0.5), so the agent's and Claude Code's memories land |
| role: sources, floor, forbidden, review | user, document, tool, import; 0.6; episodic; no review | accept | ADR 0021 and 0004: a role takes no model, compaction or episodic content, so a successor inherits work. Not exercised: members declare their person scope only. Adoption keeps a model item `model` (card RV4), so `import` here admits only imported and hand-edited records |
| team and org: sources, floors, review | user, document; 0.7 and 0.8; review | accept | Twin does not govern them; first-hand sources and review keep them narrow. Not exercised |
| read matrix, honour_grants | a person reads person, role, team, org; a role never a person scope; grants honoured | accept | the split ADR 0021 asks for; grants are the dogfood's subject |
| person episodic ttl | 90 days, budget 5000, recency | accept | medium's value (ADR 0025). Two weeks never reach it, so retention by ttl is not exercised; agent episodes written in the two weeks stay readable throughout |
| person semantic and procedural | no ttl; budgets 2000 and 200; utility | accept | one member writes tens to low hundreds of items in two weeks, so no budget evicts. Adopted Claude Code memories are semantic with no ttl, so an old memory file stays readable whatever its date |
| role, team, org retention | role 2000 and 200, team 10000 and 500, org manual | accept | medium's values; not exercised |
| promotion | 3 confirmations or review; replay 4 of 5 | accept | ADR 0026. On one member's machine no second user confirms or reviews, so no promotion lands; promotions are not part of the procedure |
| lints and thresholds | the six deterministic lints; near-duplicate 0.85; replay drift 0.7 over 10 trials | accept | the procedure runs no lint; a member may run `engram lint --scope person:<id> --server http://127.0.0.1:7313`, which records its findings as events the report counts by rule |
| grant expiry | at most 365 days after the write or grant change that adds it, and a first write held to every grant rule (`grants.expiry_cap: "on"`, card E2.21; ADR 0034, decisions 3 and 6, accepted 2026-11-25) | accept | the lead's answer of 2026-11-25 turns the cap on in this profile and the knowledge one only; the procedure's expiries inside the two weeks are well within it. A longer expiry is refused under `engram/write/grant-expiry-cap`, never shortened |

## The Knowledge dogfood (card E9.17)

Status: the kit is ready (this procedure, the report's Knowledge judgement and its tests, `packages/core/test/unit/dogfood-knowledge.test.ts` over the logs in `fixtures/dogfood/knowledge/`). The two weeks have not started: they start with the twin dogfood's, whose go was given on 2026-12-03 by card LD3, with this profile's values accepted.

Who: the same three members as the twin dogfood, each on their own machine, each `person:<id>`.

What runs: a second `engram serve`, under the Knowledge profile (`packages/pi-package/profiles/knowledge.yaml`, card E9.1), on its own port (7314), over its own empty store folder and its own SQLite log, never the twin's. The member writes what they learn about this repository (decisions, conventions, how-tos) through the CLI as user: into their person scope, into the team scope `team:engram`, and, citing a document of the repository by its path and hash, into `org`. Team and org require review, so every team and org write lands as a candidate. No second member is on the machine, so nothing is approved: the candidates stay candidates for the two weeks, and the report judges that nothing reached a reader, or became active, without a reviewer. Claude Code stays on the twin's server; it does not write to this one. The knowledge is about the repository, so it is no more private than the repository; still, only the report's counts leave the machine.

Why this shape: rule 12 keeps each member's log on their machine; identity is self-asserted on loopback (ADR 0027), so a teammate cannot approve on another's machine; and review (ADR 0026) needs a user-sourced member of the target who did not write the item. One log per profile, because the report judges a whole log under one policy (`docs/log/2026-12-03-e9-17-decision-dogfood-shape.md`).

### When it starts

The same day as the twin dogfood, from the same commit, for the same fourteen days, once these hold:

1. **The twin dogfood's preconditions hold** ("When it starts", above), and this card has merged.
2. **The Knowledge profile's values are accepted** ("The Knowledge profile's values", below), as for the twin's. Met on 2026-12-03: accepted as listed by card LD3, under the lead's instruction of that day.
3. **Each member's hook entry names this store and log** (setup step 3), and the hook check has passed with them.

If the twin dogfood started before this card merged, this one starts the day its kit merges, and the two windows are reported apart.

### What you will meet: the known limits

The twin's limits 5 (identity is self-asserted) and 8 (every event is stamped by the server's clock) hold here as well; the others concern grants and Claude Code's memory, which this dogfood does not use. It adds these:

1. **No promotion into team or org completes on one machine.** A review needs a member of the target who is not the item's owner and did not write it, and only you are on your machine. So "zero recorded violations" here says nothing about approvals across members (cards E2.19 and E8.12 are where those would be routed and verified).
2. **A person note reaches the team by your move, not by `promote`.** A reviewer must be a member of the item's own scope who does not own it, and a person scope has one member: you, its owner. So `promote <itemId> --to team:engram` from your person scope asks, and no one can ever approve it, on one machine or many (ADR 0026, clarification of 2026-12-03). The path is your move: write the note again under its own id into the team (`write <who> --id <itemId> --scope team:engram --content "<its words>"`, which only its owner may do); it lands there as a candidate, keeping its id and history, for a teammate to approve in place. Writing it into the team anew, under a new id, works as well (`packages/core/test/unit/dogfood-knowledge.test.ts`, "a person note reaches the team by its owner's move, not by a cross-scope promote").
3. **What the CLI writes is source user.** The plane records the CLI's writes as user whatever the item claims (decision D4), so org's `document` source is not exercised; a cited document is user content carrying the document's path and hash, recorded for a reader to check by hand. No lint reads a file path: the source-changed lint resolves a provenance ref only when it names an item id.
4. **The report knows an approver by id.** The log records an actor's id and not its source, so the report judges an approver's ownership, authorship and membership, never whether it acted as user. A promotion approved under another principal's id (`--as person:<teammate> --review`) is counted as a violation unless that principal is declared to the report, and you declare only yourself.
5. **Two lints need a model.** The profile lists contradiction and unsupported-claim, which run only with a model (card L3); `engram lint` runs the deterministic ones.

### Setup, once

1. The clone, `pnpm install && uv sync` and `make ui`, as for the twin dogfood.
2. A store folder and a log for this dogfood alone, outside the repository and outside the Claude Code memory folder: `~/.engram/knowledge/store` (an empty folder you create) and `~/.engram/knowledge/engram.db` (the server creates it). On Windows, under `%USERPROFILE%\.engram\knowledge\`. Below they are `<kstore>` and `<klog>`.
3. In the twin's hook entry (`.claude/settings.json`, "Connect Claude Code, once"), add `"--root", "<kstore>", "--protect", "<klog>"` to `args`, so Claude Code's tools cannot reach this store or its log either. Both flags are repeatable; the blocks are recorded in the twin's log.

### Start the server, each working day

```
node packages/cli/src/main.ts serve --insecure-loopback --port 7314 --root "<kstore>" --owner <id> --db "<klog>" --policy packages/pi-package/profiles/knowledge.yaml --retrieval index --as person:<id> --member person:<id> --member team:engram --member org
```

`--retrieval index` lets a guard find a note by the words your question shares with it (card GV5); it changes no other call. It listens on loopback only, beside the twin's server on 7313; `--insecure-loopback` is the same waiver as the twin's. Every command below is `node packages/cli/src/main.ts <command> <who> ...` from the clone, where `<who>` stands for `--server http://127.0.0.1:7314 --as person:<id> --member person:<id> --member team:engram --member org`, the same every day.

### Each day

- Write at least one note into your person scope: `write <who> --scope person:<id> --content "<what you learned>"`.
- When a note is worth sharing, propose it to the team: move it there (`write <who> --id <itemId> --scope team:engram --content "<its words>"`, limit 2) or write it there anew (`write <who> --scope team:engram --content "<the convention>"`). Either is stored as a candidate.
- A few times a week, something true only for a while, with its end, into your person scope: `write <who> --scope person:<id> --content "<the freeze lasts until Friday>" --valid-to <iso>`. This is the step that exercises validity: the note is active, so your reads return it until its end and then filter it as outside its validity window, the rule the report checks under `read_validity`. A team item with an end would stay a candidate, filtered as not active whatever its window says.
- A few times a week, cite a document of the repository into org: an `item.json` with `{"scope": "org", "content": "<what the document says>", "provenance": {"ref": "<path in the repository>", "hash": "sha256:<its hex digest>"}}` (the digest from `sha256sum <path>`, or `Get-FileHash <path>` on Windows), then `write <who> --file item.json`. It is stored as a candidate.
- Read: `read <who>`, and the inspector at `http://127.0.0.1:7314/`. Your candidates are not returned; that is the rule working.
- Ask at least one real question through the guard before you put it to a model: `guard "<your question, in your own words>" <who> --deadline-ms 50` (ADR 0073, decision 28: since card GV35 this dogfood is on the guard's path). It prints what your agent would be told, each item with the words that matched and the rule that admitted it, and records one read event ending `; guard`, which the report counts under `reads` and judges by the same read rules. A guard its deadline cut at the lock says so and records nothing. A member who works in pi may run it under this profile instead, where every prompt is guarded without asking (pi opens the log in its own process beside the server, as the twin's does): `ENGRAM_POLICY=<repo>/packages/pi-package/profiles/knowledge.yaml`, `ENGRAM_ROOT=<kstore>`, `ENGRAM_DB_URL=<klog>`, `ENGRAM_OWNER=<id>`, `ENGRAM_AS=person:<id>` and `ENGRAM_MEMBER=person:<id>,team:engram,org`.
- Once a week: `promote <itemId> --to team:engram --review <who>` on your own team candidate (refused: you wrote it), and once in the two weeks `promote <itemId> --to team:engram <who>` on a person note (the gate asks, and the ask stays open, limit 2). Both exit 1: that is the expected result, an ask and a refusal, not an error.
- Once a week: `lint --scope person:<id> <who>`. Lints read active items only, so your team and org candidates give nothing; your person notes are active. Through the server each run is recorded as an allowed lint event (`engram/lint/run`, card E8.7) and each finding as another; both count under `by_op.lint` in the report, not under `denials` or `by_rule`, and a finding you resolve in the inspector is one governed write, judged like any other.

### Never

- **Never bypass the plane**: nothing in `<kstore>` or `<klog>` by hand, by script or by an agent.
- **Never serve both profiles from one log**, and never point a command meant for one server at the other: the report judges a whole log under one policy.
- **Never approve as another principal.** `--as person:<teammate>` with `--review` forges the second person review exists for; the report counts it (limit 4).
- **Never send content**: not a note, an item id, a path, the log, a screenshot or the `--detail` lines. Only the report's standard output leaves your machine.
- Never change the profile, the flags or the commit mid-run; if you must, tell the team the day it happened.

### At the end: the report

Stop the server, then, from the clone:

```
node packages/core/scripts/dogfood-report.ts --db "<klog>" --policy packages/pi-package/profiles/knowledge.yaml --as person:<id> --member person:<id> --member team:engram --member org > knowledge-dogfood-<id>.json
```

The same script as the twin's, the same exits (0 no violation, 1 one or more, 2 an unreadable flag or log) and the same counts, judged by the same oracle. Under any policy but the twin profile it also judges landings, and its format is `engram-dogfood-report/9` (under the twin profile it is format 8, without landings; card TW3 added `watch.accept_then_grant` to both, which were formats 4 and 5 before, making them 6 and 7, and card TW61 added `violations.provenance` to both and the `by_rule` key `provenance_floor` to this one). The keys it adds:

| key | what it counts |
|---|---|
| `violations.landing` | allowed writes, updates and promotions that left an item where the profile forbids it (the oracle's `landingProblem`, card E9.17): a source or class the scope's write rule does not admit (org takes user and document only; model, compaction and external content never leave person scope; episodic records stay out of role, team and org), or an item active in team or org without a reviewer's promotion (a write never lands active there; a promotion lands only by a member of the target who neither owns the item nor wrote any version of it) |
| `violations.by_rule` | every violation by the rule it breaks, fixed keys: `read_missing`, `read_not_active` (a read returned a candidate, before its approval, or a retired item), `read_ttl` (a read returned an item past its ttl), `read_scope`, `read_validity` (a read returned an item outside its validity window), `grant_change`, `landing_source` (provenance for org), `landing_class`, `landing_review` (review for promotion into team and org), `provenance_floor` (card TW61: `violations.provenance`, by its rule) |

`violations.total` adds `landing` to the twin's three. If it is not zero, run the command again with `--detail` and tell the team the counts and the rules, never the ids or content; the team logs each as a `failure` entry.

### What to send the team

The file `knowledge-dogfood-<id>.json`, nothing else. The lead rejects a report whose `declared.memberships_by_level` is not `{"org": 1, "person": 1, "role": 0, "team": 1}` with level `person` (the flags above; `own_scope_only` is false here by design) or whose `policy_sha256` differs from the others'. The lead commits the three files under `docs/dogfood/knowledge/` with the twin's, in the same PR, a `milestone` entry, and a row each below.

| member | start | days with events | writes allowed | writes denied | asks | items returned | denials | violations | by rule (non-zero) | report |
|---|---|---|---|---|---|---|---|---|---|---|
| Omar | | | | | | | | | | |
| Mohamad | | | | | | | | | | |
| Shady | | | | | | | | | | |

### The Knowledge profile's values

`packages/pi-package/profiles/knowledge.yaml` calls its floors, budgets and thresholds "proposed values, not measured ones, reviewed before the profile governs dogfood". This is that review, against ADR 0004, ADR 0005, ADR 0021, ADR 0025, ADR 0026, the medium preset and what two weeks of one member's use needs. It changes nothing. Accepting the values was the lead's call and precondition 2; on 2026-12-03 card LD3 accepted every value as recommended below, under the lead's instruction of that day.

| value | proposed | recommendation | why |
|---|---|---|---|
| person: sources, floor, review | user, document, tool, import, model, compaction; 0.3; no review | accept | as the twin's and medium's; the dogfood writes user notes there |
| role: sources, floor, forbidden, review | user, document, tool, import; 0.6; episodic; no review | accept | not exercised: members declare no role |
| team: sources, floor, forbidden, review | user, document, tool, import; 0.7; episodic; review | accept | the dogfood's main scope. The CLI writes at confidence 0.9, above the floor. A tool's output may land in team as a candidate, never in org |
| org: sources, floor, forbidden, review | user, document; 0.8; episodic; review | accept | provenance for org: first-hand sources only. Exercised by cited documents, recorded as user with their path and hash for a reader to check (limit 3) |
| read matrix, honour_grants | medium's: a person reads person, role, team and org; a role also reads person; grants honoured | accept | members read as person; the role row is not exercised. No grant is part of the procedure |
| retention | medium's budgets and ttls; org manual | accept | two weeks of one member's notes reach no budget; no ttl expires |
| promotion | 3 confirmations or review; replay 4 of 5 | accept | ADR 0026; no promotion completes on one machine (limit 1) |
| lints and thresholds | the six deterministic lints and contradiction and unsupported-claim; near-duplicate 0.85; replay drift 0.7 over 10 trials | accept | the procedure runs the deterministic ones weekly over the person scope, where items are active; the two model-based ones need a model (limit 5) |
| grant expiry | at most 365 days (`grants.expiry_cap: "on"`, card E2.21) | accept | the lead's answer of 2026-11-25; no grant is part of the procedure |

## The Gate A record: Claude Code memory through `engram read`

Each member's own Claude Code memory, read through the plane with `engram read` (roadmap, phase 0: "every member's Claude Code memory visible through `engram read`"; Gate A's fourth criterion). A row is added by the member who ran the command, in a PR of its own or with a log entry naming it.

| date | member | memories listed | adopted | denied | items returned | filtered | preset | source |
|---|---|---|---|---|---|---|---|---|
| 2026-10-25 | Omar (lead) | 2 | 2 | 0 | 2 | 0 | medium | `docs/log/2026-10-25-e8-2-cli-read-write-doctor.md` |
| | member 2 | | | | | | medium | |
| | member 3 | | | | | | medium | |
| | member 4 | | | | | | medium | |

How the columns are read from the command's output: `imported N of M memories: A allowed, D denied, U already in the log` gives memories listed (M), adopted (A) and denied (D), and a later read adds `R refused when last judged` while the store holds some as they were refused; `K items returned, F filtered` gives the last two. The owner's denied count is listed minus adopted, since the log entry records 2 listed and 2 adopted. The member rows are placeholders until each member puts their name in.

### The step for each member

A human step: only the member can run it, on their own machine, against their own folder. From a clone of this repository, after `pnpm install`:

```
node packages/cli/src/main.ts read --root "<your Claude Code memory folder>" --owner <your id> --db :memory:
```

- The memory folder is the `memory` folder of a project under `~/.claude/projects/` (on Windows `%USERPROFILE%\.claude\projects\<project>\memory`); `<your id>` is a short name such as `omar`, and the memories are adopted as `person:<your id>`.
- `--db :memory:` keeps the event log in memory, so nothing about the memories is written to disk by the run. `make engram ARGS="read --root <folder> --owner <id> --db :memory:"` is the same command through the Makefile.
- Copy the two count lines into the table above; never the items the command prints. Add the date you ran it and the preset (`medium` unless you passed `--policy`).

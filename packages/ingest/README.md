# @engram/ingest

Readers of a person's own agent sessions and chat exports, the person's source cache, and the counts and plan behind `engram ingest scan` and `engram ingest stage` (card TW21, ADR [0063](../../docs/decisions/0063-the-employee-twin.md) decisions 3 and 4). Back to the [root README](../../README.md).

## Your own words, from session to colleague

Six steps, each command with your workspace's flags (`--root`, `--db`):

```
engram ingest scan ~/.claude/projects                  # what is there; nothing written
engram ingest stage ~/.claude/projects --owner dana --dry-run   # each prompt to be staged, its file and place
engram ingest stage ~/.claude/projects --owner dana    # the person's typed prompts, as candidates
engram review list --owner dana; engram promote <id> --to person:dana --review --owner dana
engram grants <id> --add person:bob,class=semantic,mode=read,expires=2027-01-01T00:00:00Z --owner dana
engram read --item <id> --as person:bob; and at the end: engram erase --person person:dana
```

## Rules

- **Only the person's own typed words are staged.** A reader says who wrote each record as its format says; whether a record is the person's own is core's rule (`authorship` in [`packages/core/src/ingest.ts`](../core/src/ingest.ts)), so an agent's reply, a tool's output, a system prompt, an instruction file, anything a harness put into a human's turn, a session no person drove (an SDK or `exec` run, a subagent's thread) and a turn the export names another author for are never staged. A staged row is a semantic `import` candidate the gate judges as any import, its `provenance.ref` naming the batch, the reader, the source's sha256 and the record's locator, which starts with the file's name: `ingest:<batch>/<reader>/sha256:<hex>#file:<name>/<place>`.
- **No secret and no personal data is staged, whatever the policy.** Before anything is written, core's `screenStaged` runs the content guards' secret and personal-data rules over each prompt; a match leaves the prompt out, counted by rule, and scan shows those counts first. The prompt is left out rather than rewritten, so what is staged stays verbatim.
- **Fail closed.** Each reader recognises its format by the shape of the bytes, never by a file's name, and refuses a version or a shape it was not written against, naming what it saw. Nothing of a refused source is read. A Claude Code transcript must be named for its session.
- **A forged file is catchable.** Scan and stage print each source's path, size and modified time; a session file outside Claude Code's, Codex's or pi's own folders is staged only with `--allow-outside`; `--dry-run` shows every prompt before anything is written. An agent with file tools can still write a well-formed file inside a harness's folder, so the person's review before accepting is the last check.
- **Large folders stream.** Files are read as they are found, a line at a time, and only the person's own turns keep their text; what a walk passes over (dot folders, links, set-aside transcripts, a ZIP three levels deep) is listed with its reason.
- **Mail, calendars and chats name other people (card TW22).** `--me` names the person by each id such a source uses (an address, in any case; a Slack member id; a Telegram user id; a WhatsApp or LINE display name, matched exactly, case and spacing included); a Signal export marks her own messages itself. A mail keeps only what she wrote above the quote: the quoted reply, the attribution ("On ... wrote:" and its German, French, Spanish, Italian, Dutch, Scandinavian, Finnish and Polish forms, indented or wrapped over up to six lines, or "Sam Lee wrote:" before a quotation), an Outlook block in those languages ("-----Ursprüngliche Nachricht-----", "De : ... Envoyé :") and the signature are cut. A mail is hers by its From header, which any sender can set, so a message in her inbox from her own address is staged as hers: point the reader at her Sent folder. A calendar event she organised keeps its summary, description and window; one another person organised that she accepted is staged as her acceptance, its window and a count of its attendees, none of the organiser's words; attendees are a count only. Inside her text, every third party's address, phone number or other match of the guards' personal-data table (found after NFKC folding, with invisible format characters taken out and digits of any script read as ASCII; a git trailer's address too; a bare run of 10 or 11 digits as a number), and every Slack mention, number mention and handle, becomes a pseudonym (`[email-1]`, `[phone-2]`, `[member-1]`), the same within a batch, its number left out when a later stage checks for repeats; her own become `[me]`; `--dry-run` prints what each stands for to stderr, for her alone. A multi-party source's file name and a Telegram chat's id appear in `provenance.ref` only as a short hash (`h-<12 hex>`). Names are not redacted. What others wrote is staged only with `--include-received`, as `external`, which no grant may name, after she confirms she may record it (asked on stdin, or `--yes`; the MCP tool takes a confirm token); every shipped policy but medium-trust denies an `external` row in a person scope, so there the gate denies each one and the report says why. The plan counts the third parties' identifiers it saw and those left in a grantable row, its words and its reference, which is zero.
- **No policy, no model, no pi.** Biome's restricted imports refuse pi here as in core, and a test walks the dependency closure.
- **The cache is the person's and the log's.** The rows a stage wrote as the person's own are kept under `<.engram>/ingest/<log key>/<person>/`, the log key a hash of the log's own id, so two logs never share a cache: one file per source, never a tool's output, an agent's `model` row or a prompt the screen left out. `engram erase` and `POST /erase` delete the person's folder of that log and say so in the report and the signed receipt. For a Postgres log, the cache lies on the machine that ran the stage, and the erasure must run there.

## Readers

| reader | source | the person's typed prompt | refused when |
|---|---|---|---|
| `claude-code` | `projects/<project>/<session>.jsonl` | a `user` entry that is not a subagent's, meta, a compaction summary, a tool result, a command, a command's output or a harness marker; reminders and IDE context cut | an unknown entry type, an unknown user block, a Claude Code version outside 1.x and 2.x |
| `codex` | `sessions/YYYY/MM/DD/rollout-*.jsonl` | a `user_message` event, or a paged thread's `UserMessage` item; the form before rust-v0.32.0 from its user messages | an unknown line type or history mode |
| `pi` | pi session files, version 3 | a `message` with role `user`, on every branch | a version other than 3, an unknown entry type |
| `chatgpt-export` | `conversations.json`, `conversations-NNN.json` | a `user` message of type `text` or `multimodal_text`, not hidden | no `mapping`, an unknown role or user content type |
| `claude-export` | `conversations.json` | a `human` message's `text` blocks | an unknown sender or human block |
| `mbox` | a mailbox (RFC 4155), streamed a message at a time | a message whose From address is one of `--me`, not `Auto-Submitted`, above its quote | never: a mailbox states no version |
| `eml` | one message (RFC 5322) | as `mbox` | a message postal-mime will not parse (more than 256 MIME levels deep, among others); in an `mbox` such a message is skipped and counted |
| `ics` | an iCalendar file | an event she organised (or one with no organiser), not cancelled; her acceptance of another's event; an event whose times do not read is skipped and counted | a VERSION other than 2.0, a file that does not parse |
| `slack` | a workspace export's day files and lists | a message whose `user` is one of `--me`, quotes dropped | a message subtype it does not know |
| `telegram` | Telegram Desktop's `result.json` or a chat's export (ported from Doppelganger) | the account holder's typed message, not a forward | neither shape |
| `whatsapp` | a chat's `.txt` export, named directly (ported from Doppelganger) | a message whose sender's name is one of `--me` | not recognised without its prefix |
| `line` | a LINE chat's `.txt` export, named directly (ported from Doppelganger) | a message whose sender's name is one of `--me`, not a sticker, call or unsent notice | a `[LINE]` header with no message under it |
| `signal` | a Signal export's `main.jsonl` (ported from Doppelganger) | a standard message of the `self` recipient or marked outgoing, a mention made `[member]` | a backup version other than 1, no recipient or chat item |

A path may be a file, a folder (walked for `.jsonl`, `.json` and `.zip`, following no link, skipping dot folders and set-aside transcripts) or an export ZIP, whose conversations files are read in memory, one ZIP level inside it too.

## Main modules

| module | what it holds |
|---|---|
| `src/reader.ts` | the `Reader` interface, `IngestRecord` (`{source, record_id, author, kind, ts, text, sha256, locator}`), `UnknownFormatError` |
| `src/readers/` | the thirteen file readers, and card TW23's git and review readers |
| `src/mail.ts` | one mail message as a record, postal-mime's parse and the quote-stripping rules |
| `src/redact.ts` | third parties' identifiers made pseudonyms, and their count |
| `src/jsonl.ts`, `src/zip.ts` | JSON Lines with a torn last line, CRLF and a byte order mark; a small ZIP reader (stored and deflated, CRC-32 checked) |
| `src/sources.ts` | the walk, the harnesses' own folders, and the match of each source to its reader |
| `src/stage.ts` | the scan counts and the stage plan |
| `src/cache.ts` | the person's source cache |

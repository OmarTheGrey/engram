# @engram/ingest

Readers of a person's own agent sessions and chat exports, the person's source cache, and the counts and plan behind `engram ingest scan` and `engram ingest stage` (card TW21, ADR [0063](../../docs/decisions/0063-the-employee-twin.md) decisions 3 and 4). Back to the [root README](../../README.md).

## Rules

- **Only the person's own typed words are staged.** A reader says who wrote each record as its format says; whether a record is the person's own is core's rule (`authorship` in [`packages/core/src/ingest.ts`](../core/src/ingest.ts)), so an agent's reply, a tool's output, a system prompt, an instruction file and anything a harness put into a human's turn are never staged. A staged row is a semantic `import` candidate the gate judges as any import, its `provenance.ref` naming the batch, the reader, the source's sha256 and the record's locator: `ingest:<batch>/<reader>/sha256:<hex>#<locator>`.
- **Fail closed.** Each reader recognises its format by the shape of the bytes, never by a file's name, and refuses a version or a shape it was not written against, naming what it saw. Nothing of a refused source is read.
- **No policy, no model, no pi.** Biome's restricted imports refuse pi here as in core, and a test walks the dependency closure.
- **The cache is the person's.** The records a stage wrote are kept under the workspace's `.engram/ingest/<person>/`, one file per source, so a later span check (core's `checkSpan`) can reread them after a transcript is swept; never a tool's output or a row the guards denied. `engram erase` and `POST /erase` delete the person's folder.

## Readers

| reader | source | the person's typed prompt | refused when |
|---|---|---|---|
| `claude-code` | `projects/<project>/<session>.jsonl` | a `user` entry that is not a subagent's, meta, a compaction summary, a tool result, a command, a command's output or a harness marker; reminders and IDE context cut | an unknown entry type, an unknown user block, a Claude Code version outside 1.x and 2.x |
| `codex` | `sessions/YYYY/MM/DD/rollout-*.jsonl` | a `user_message` event, or a paged thread's `UserMessage` item; the form before rust-v0.32.0 from its user messages | an unknown line type or history mode |
| `pi` | pi session files, version 3 | a `message` with role `user`, on every branch | a version other than 3, an unknown entry type |
| `chatgpt-export` | `conversations.json`, `conversations-NNN.json` | a `user` message of type `text` or `multimodal_text`, not hidden | no `mapping`, an unknown role or user content type |
| `claude-export` | `conversations.json` | a `human` message's `text` blocks | an unknown sender or human block |

A path may be a file, a folder (walked for `.jsonl`, `.json` and `.zip`, following no link, skipping dot folders and set-aside transcripts) or an export ZIP, whose conversations files are read in memory, one ZIP level inside it too.

## Main modules

| module | what it holds |
|---|---|
| `src/reader.ts` | the `Reader` interface, `IngestRecord` (`{source, record_id, author, kind, ts, text, sha256, locator}`), `UnknownFormatError` |
| `src/readers/` | the five readers |
| `src/jsonl.ts`, `src/zip.ts` | JSON Lines with a torn last line, CRLF and a byte order mark; a small ZIP reader (stored and deflated, CRC-32 checked) |
| `src/sources.ts` | the walk and the match of each source to its reader |
| `src/stage.ts` | the scan counts and the stage plan |
| `src/cache.ts` | the person's source cache |

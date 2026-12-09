// The source cache (card TW21; the twin plan's rule 10): the records a stage
// wrote, kept on the person's machine so a later check (card TW25's span
// check, core's `checkSpan`) can reread the exact text a staged row came
// from after its transcript is swept (Claude Code deletes transcripts after
// `cleanupPeriodDays`, 30 by default). Per log and per person (card TW21's
// review, finding 2): `<.engram>/ingest/<ingestLogKey(the log's id)>/<person>/`,
// the folder names core's `ingestLogKey` and `personFolder` give, so two
// logs under one home never share a cache and an offboarding erases only its
// own log's; one file per source, `<sha256>.jsonl`, named by the source
// file's sha256: a header line naming the source's path, size and modified
// time, then one line per record the gate allowed as the person's own
// (`import`), and (card TW23) each allowed count over the person's own
// commits (`tool`), so a rerun does not state it again. Only those (finding 1): an agent's stage writes `model` rows,
// which are never cached, so they never count as staged for the person; a
// tool's output, an agent's reply and a row the screen or the gate refused
// are never cached either, so a secret a transcript held does not move here.
// The folder is the person's data outside the log: `engram erase` and POST
// /erase delete it after the offboarding (packages/server/src/erase.ts,
// `eraseIngestCache`), and the hook and the MCP tools treat it as a
// protected place, so no agent's file tool can write a record a span check
// would then trust. Never committed: it lives under the home's or the log's
// `.engram` folder, never in a repository. For a Postgres log the cache lies
// on the machine that ran the stage, and only an erasure run there finds it.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { personFolder, textSha256 } from "@engram/core";
import type { IngestRecord, SourceMeta } from "./reader.ts";
import { stagedKey } from "./redact.ts";

export const CACHE_FORMAT = "engram.ingest-cache/1";

/**
 * One cached record: the record, its text's sha256, its dedup key, the
 * staged item's id and batch, the kind the plane recorded (always `import`:
 * only the person's own rows are cached), and the source file as found.
 */
export interface CachedRecord extends IngestRecord {
  text_sha256: string;
  dedup: string;
  item_id: string;
  batch: string;
  /**
   * `import`, the person's own words; or (card TW23) `tool`, a count over
   * the person's own commits in core's words, cached so a rerun does not
   * state it again. Only `import` rows count as the person's staged words.
   */
  kind_recorded: "import" | "tool";
  file: SourceMeta;
}

/**
 * The cache folder of `person` (a person scope) under a log's cache folder
 * (`<.engram>/ingest/<ingestLogKey>`).
 */
export const cacheFolder = (root: string, person: string): string =>
  join(root, personFolder(person));

/** Every record cached for `person`, in file and line order; a line that is not one is skipped. */
export function cachedRecords(root: string, person: string): CachedRecord[] {
  const folder = cacheFolder(root, person);
  if (!existsSync(folder)) return [];
  const out: CachedRecord[] = [];
  for (const name of readdirSync(folder).sort()) {
    if (!/^[0-9a-f]{64}\.jsonl$/.test(name)) continue;
    const lines = readFileSync(join(folder, name), "utf8").split("\n");
    for (const line of lines.slice(1)) {
      if (line.trim() === "") continue;
      try {
        out.push(JSON.parse(line) as CachedRecord);
      } catch {
        // A line torn by a crash mid-append is not a record.
      }
    }
  }
  return out;
}

/** The cached record a staged row's reference names: its source's sha256 and locator. */
export function cachedRecord(
  root: string,
  person: string,
  sha256: string,
  locator: string,
): CachedRecord | undefined {
  return cachedRecords(root, person).find((r) => r.sha256 === sha256 && r.locator === locator);
}

/** The dedup keys already staged for `person`, so a second stage of the same prompt stages nothing. */
export const stagedKeys = (root: string, person: string): Set<string> =>
  new Set(
    cachedRecords(root, person)
      .filter((r) => r.kind_recorded === "import")
      .map((r) => r.dedup),
  );

/**
 * The commit counts staged before for `person` (card TW23) from the
 * repository `repo` (its root as git names it, the counts' source path), by
 * locator (`stats:<path>@<period>`), the latest of each: its words' dedup
 * key and item. Another repository's counts are never matched, though it
 * has the same folder and year (the review fix pass, finding 2).
 */
export function stagedCounts(
  root: string,
  person: string,
  repo: string,
): Map<string, { dedup: string; item_id: string }> {
  const out = new Map<string, { dedup: string; item_id: string }>();
  for (const r of cachedRecords(root, person))
    if (r.kind_recorded === "tool" && r.source === "git" && r.file?.path === repo)
      out.set(r.locator, { dedup: r.dedup, item_id: r.item_id });
  return out;
}

/** Appends a staged record to its source's cache file, made with its header when new. */
export function cacheRecord(
  root: string,
  person: string,
  record: IngestRecord,
  staged: { item_id: string; batch: string; file: SourceMeta },
  kind: "import" | "tool" = "import",
): void {
  const folder = cacheFolder(root, person);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${record.sha256}.jsonl`);
  if (!existsSync(file))
    writeFileSync(
      file,
      `${JSON.stringify({ format: CACHE_FORMAT, source: record.source, ...staged.file })}\n`,
    );
  const cached: CachedRecord = {
    ...record,
    text_sha256: textSha256(record.text),
    // The stage's own key (card TW22): pseudonyms' numbers left out.
    dedup: stagedKey(record.text),
    ...staged,
    kind_recorded: kind,
  };
  appendFileSync(file, `${JSON.stringify(cached)}\n`);
}

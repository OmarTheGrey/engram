// The source cache (card TW21; the twin plan's rule 10): the records a stage
// wrote, kept on the person's machine so a later check (card TW25's span
// check, core's `checkSpan`) can reread the exact text a staged row came
// from after its transcript is swept (Claude Code deletes transcripts after
// `cleanupPeriodDays`, 30 by default). Per person, under the workspace's
// `.engram/ingest/<person>/`, the folder name core's `personFolder` gives;
// one file per source, `<sha256>.jsonl`, named by the source file's sha256:
// a header line, then one line per record the gate allowed. Only those: a
// tool's output, an agent's reply and a row the guards denied are never
// cached, so a secret a transcript held does not move here. The folder is
// the person's data outside the log: `engram erase` and POST /erase delete
// it after the offboarding (packages/server/src/erase.ts,
// `eraseIngestCache`), and the hook and
// the MCP tools treat it as a protected place, so no agent's file tool can
// write a record a span check would then trust. Never committed: it lives
// under the home's or the log's `.engram` folder, never in a repository.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { dedupKey, personFolder, textSha256 } from "@engram/core";
import type { IngestRecord } from "./reader.ts";

export const CACHE_FORMAT = "engram.ingest-cache/1";

/** One cached record: the record, its text's sha256, its dedup key, and the staged item's id. */
export interface CachedRecord extends IngestRecord {
  text_sha256: string;
  dedup: string;
  item_id: string;
  batch: string;
}

/**
 * The cache folder of `person` (a person scope) under a workspace's ingest
 * root (core's `ingestRoot`: `<.engram>/ingest`).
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
  new Set(cachedRecords(root, person).map((r) => r.dedup));

/** Appends a staged record to its source's cache file, made with its header when new. */
export function cacheRecord(
  root: string,
  person: string,
  record: IngestRecord,
  staged: { item_id: string; batch: string },
): void {
  const folder = cacheFolder(root, person);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${record.sha256}.jsonl`);
  if (!existsSync(file))
    writeFileSync(
      file,
      `${JSON.stringify({ format: CACHE_FORMAT, source: record.source, sha256: record.sha256 })}\n`,
    );
  const cached: CachedRecord = {
    ...record,
    text_sha256: textSha256(record.text),
    dedup: dedupKey(record.text),
    ...staged,
  };
  appendFileSync(file, `${JSON.stringify(cached)}\n`);
}

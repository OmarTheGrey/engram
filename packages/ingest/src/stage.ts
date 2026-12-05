// What `engram ingest scan` counts and what `engram ingest stage` writes
// (card TW21). Scan counts every record per source and kind and the
// person's own typed prompts among them; it writes nothing. A stage plan
// takes only the records core's `authorship` finds the person's own
// (ADR 0063, decision 4), each once (core's `dedupKey`), at least
// `minChars` long, never one an earlier stage already wrote (the cache's
// keys), and turns each into an import row: semantic, a candidate, claiming
// kind `import`, its provenance reference naming the batch, the reader, the
// source's sha256 and the record's locator (core's `ingestRef`). The gate
// decides each row when the CLI writes it through `importRows`, as any
// import: the guards, consent and the injection screen judge it there.
import {
  authorship,
  dedupKey,
  type ImportSource,
  ingestRef,
  type OwnerIdentity,
} from "@engram/core";
import { type IngestRecord, RECORD_KINDS, type ReaderName, type RecordKind } from "./reader.ts";
import type { Read, Refusal } from "./sources.ts";

export interface SourceCounts {
  source: ReaderName;
  files: number;
  /** The format versions the files state (a Claude Code or Codex version, a schema version). */
  versions: string[];
  records: number;
  kinds: Partial<Record<RecordKind, number>>;
  /** Records core finds the person's own typed words, with text. */
  own: number;
  /** Lines not read: a torn last line, a malformed one. */
  skipped_lines: number;
}

export interface ScanReport {
  files: number;
  sources: SourceCounts[];
  refused: Refusal[];
  bounded: string[];
}

const ownWithText = (r: IngestRecord, identity: OwnerIdentity) =>
  authorship(r.author, identity) === "own" && r.text.trim() !== "";

/** The counts of a read, per reader and kind; no record's text. */
export function scanCounts(read: Read, identity: OwnerIdentity): ScanReport {
  const by = new Map<ReaderName, SourceCounts>();
  for (const result of read.results) {
    const c = by.get(result.reader) ?? {
      source: result.reader,
      files: 0,
      versions: [],
      records: 0,
      kinds: {},
      own: 0,
      skipped_lines: 0,
    };
    c.files++;
    if (!c.versions.includes(result.version)) c.versions.push(result.version);
    c.records += result.records.length;
    c.skipped_lines += result.skipped;
    for (const r of result.records) {
      c.kinds[r.kind] = (c.kinds[r.kind] ?? 0) + 1;
      if (ownWithText(r, identity)) c.own++;
    }
    by.set(result.reader, c);
  }
  const order = (k: RecordKind) => RECORD_KINDS.indexOf(k);
  const sources = [...by.values()]
    .map((c) => ({
      ...c,
      versions: c.versions.sort(),
      kinds: Object.fromEntries(
        Object.entries(c.kinds).sort(([a], [b]) => order(a as RecordKind) - order(b as RecordKind)),
      ),
    }))
    .sort((a, b) => (a.source < b.source ? -1 : a.source > b.source ? 1 : 0));
  return { files: read.results.length, sources, refused: read.refused, bounded: read.bounded };
}

export interface StageOptions {
  identity: OwnerIdentity;
  /** The run's batch id: a plain segment (core's ingestRef). */
  batch: string;
  /** The time a record without its own takes as valid_from. */
  at: string;
  /** The shortest text staged, in characters (code points). */
  minChars: number;
  /** Stage only records written at or after this time. */
  since?: string;
  confidence: number;
  /** Dedup keys an earlier stage already wrote (the cache's). */
  already: ReadonlySet<string>;
}

export interface PlannedRecord {
  record: IngestRecord;
  /** The row the import writes. */
  source: ImportSource;
}

export interface StagePlan {
  rows: PlannedRecord[];
  /** Own records left out: too short, a repeat in this run, staged before, older than `since`. */
  skipped: { short: number; repeated: number; already_staged: number; before_since: number };
}

/** The import rows a stage writes from a read (see the module comment). */
export function stagePlan(read: Read, options: StageOptions): StagePlan {
  const rows: PlannedRecord[] = [];
  const skipped = { short: 0, repeated: 0, already_staged: 0, before_since: 0 };
  const seen = new Set<string>();
  for (const result of read.results)
    for (const raw of result.records) {
      if (!ownWithText(raw, options.identity)) continue;
      const record = { ...raw, text: raw.text.trim() };
      if ([...record.text].length < options.minChars) {
        skipped.short++;
        continue;
      }
      if (options.since !== undefined && record.ts !== null && record.ts < options.since) {
        skipped.before_since++;
        continue;
      }
      const key = dedupKey(record.text);
      if (options.already.has(key)) {
        skipped.already_staged++;
        continue;
      }
      if (seen.has(key)) {
        skipped.repeated++;
        continue;
      }
      seen.add(key);
      rows.push({
        record,
        source: {
          class: "semantic",
          content: record.text,
          confidence: options.confidence,
          valid_from: record.ts ?? options.at,
          valid_to: null,
          ttl: null,
          status: "candidate",
          provenance: { kind: "import" },
          ref: ingestRef({
            batch: options.batch,
            source: record.source,
            sha256: record.sha256,
            locator: record.locator,
          }),
        },
      });
    }
  return { rows, skipped };
}

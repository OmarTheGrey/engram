// What `engram ingest scan` counts and what `engram ingest stage` writes
// (card TW21). Scan counts every record per source and kind and the
// person's own typed prompts among them, lists each source with its path,
// size and modified time, and counts what a stage would leave out and why;
// it writes nothing. A stage plan takes only the records core's `authorship`
// finds the person's own (ADR 0063, decision 4), each once (core's
// `dedupKey`), at least `minChars` long, written at or after `since`, never
// one an earlier stage already wrote as the person's (the cache's keys),
// from a session file inside its harness's folders unless `allowOutside`,
// and only when core's screen finds no secret or personal data in it, the
// guards' own rules run whatever the policy turns on (card TW21's review,
// findings 4 and 8). Each becomes an import row: semantic, a candidate,
// claiming kind `import`, its provenance reference naming the batch, the
// reader, the source's sha256 and the record's locator, which starts with
// the file's name (core's `ingestRef`). The gate still decides each row when
// the CLI writes it through `importRows`, as any import.
//
// Card TW22: a record of a source that names more than one party (a mail, a
// calendar, a chat; reader.ts's MULTI_PARTY) has every third party's
// identifier in its text made a pseudonym first (redact.ts), one table per
// batch, so the screen then judges the row with the pseudonyms in place and
// the cache keeps the text as staged. A message another person wrote is
// staged only with `includeReceived`, and then as `external`, which no grant
// may ever name; an event's end is its row's valid_to. The plan counts the
// third parties' identifiers it saw and those left in a row that can be
// granted (an `import` row), which must be zero.
import {
  authorship,
  type ImportSource,
  ingestKind,
  ingestRef,
  type OwnerIdentity,
  parseIngestRef,
  screenStaged,
} from "@engram/core";
import {
  type IngestRecord,
  MULTI_PARTY,
  RECORD_KINDS,
  type RecordKind,
  type SourceMeta,
  type SourceName,
} from "./reader.ts";
import {
  newPseudonyms,
  type Pseudonyms,
  redact,
  stagedKey,
  thirdPartyIdentifiers,
} from "./redact.ts";
import type { Read, Refusal } from "./sources.ts";

/** The shortest prompt staged by default, in characters: "yes" and "go on" say nothing to keep. */
export const MIN_CHARS = 12;

export interface SourceCounts {
  source: SourceName;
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

/** A source read, as scan and stage print it. */
export interface SourceLine extends SourceMeta {
  reader: SourceName;
  /** A session file outside its harness's own folders. */
  outside: boolean;
}

export interface ScanReport {
  files: number;
  sources: SourceCounts[];
  /** Every source read, with its path, size, modified time and sha256. */
  read: SourceLine[];
  /** What a stage with the defaults would leave out of the person's own prompts, and why. */
  would_skip: StagePlan["skipped"];
  /** The prompts a stage with the defaults would write. */
  would_stage: number;
  refused: Refusal[];
  /** What the walk passed over, and why. */
  skipped: Refusal[];
  bounded: string[];
}

const ownWithText = (r: IngestRecord, identity: OwnerIdentity) =>
  authorship(r.author, identity) === "own" && r.text.trim() !== "";

/** The sources of a read, as printed. */
export const sourceLines = (read: Read): SourceLine[] =>
  read.results.map((r) => ({
    reader: r.reader,
    path: r.source?.path ?? r.path,
    size: r.source?.size ?? 0,
    mtime: r.source?.mtime ?? null,
    sha256: r.source?.sha256 ?? "",
    outside: r.outside === true,
  }));

/** The counts of a read, per reader and kind; no record's text. */
export function scanCounts(read: Read, identity: OwnerIdentity, at: string): ScanReport {
  const by = new Map<SourceName, SourceCounts>();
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
  const plan = stagePlan(read, {
    identity,
    batch: "scan",
    at,
    minChars: MIN_CHARS,
    confidence: 0.7,
    already: new Set(),
    allowOutside: false,
  });
  return {
    files: read.results.length,
    sources,
    read: sourceLines(read),
    would_skip: plan.skipped,
    would_stage: plan.rows.length,
    refused: read.refused,
    skipped: read.skipped,
    bounded: read.bounded,
  };
}

export interface StageOptions {
  identity: OwnerIdentity;
  /** The run's batch id: a plain segment (core's ingestRef). */
  batch: string;
  /** The time a record without its own takes as valid_from. */
  at: string;
  /** The shortest text staged, in characters (code points). */
  minChars: number;
  /** Stage only records written at or after this time (any ISO 8601 form; compared as instants). */
  since?: string;
  confidence: number;
  /** Dedup keys an earlier stage already wrote as the person's own (the cache's). */
  already: ReadonlySet<string>;
  /** Stage from session files outside their harness's own folders too. */
  allowOutside: boolean;
  /**
   * Card TW23: also stage what another named person typed (a colleague's
   * review comment), claiming kind `external`, never `import`: the person's
   * own words only are `import`. Absent, others' records are never staged.
   */
  others?: "external";
  /**
   * Card TW22: also stage what other people wrote in a mail, calendar or
   * chat source, as `external`; the same as `others: "external"` (core's
   * `ingestKind`), named apart so a stage can count what it left out. The
   * person confirms they may (Engram cannot check another person's
   * consent), and the gate decides: every shipped policy refuses an
   * `external` row in a person scope but medium-trust's.
   */
  includeReceived?: boolean;
  /**
   * The batch's pseudonym table (card TW22's review fix pass): the caller's,
   * so a dry run can show the person what each pseudonym stands for; a new
   * one when absent.
   */
  pseudonyms?: Pseudonyms;
}

export interface PlannedRecord {
  record: IngestRecord;
  /** The source file the record is from. */
  file: SourceMeta;
  /** The row the import writes. */
  source: ImportSource;
  /** Card TW23: what the stage's report says beside the row (a count that replaces an earlier one). */
  note?: string;
}

export interface StagePlan {
  rows: PlannedRecord[];
  /**
   * Own records left out: too short, a repeat in this run, staged before,
   * older than `since`, from a session file outside its harness's folders,
   * and, by the screen's rule kind, holding a secret or personal data.
   */
  skipped: {
    short: number;
    repeated: number;
    already_staged: number;
    before_since: number;
    outside: number;
    screened: Record<string, number>;
    /** Other people's messages, not staged without `includeReceived` (card TW22). */
    received: number;
  };
  /**
   * Third parties' identifiers (card TW22): `seen` in the text of the
   * records read from mail, calendar and chat sources; `pseudonymised`, those
   * the redactor replaced; `in_grantable`, those left in an `import` row,
   * which can be granted once its owner accepts it: zero.
   */
  third_party: { seen: number; pseudonymised: number; in_grantable: number };
}

/** The import rows a stage writes from a read (see the module comment). */
export function stagePlan(read: Read, options: StageOptions): StagePlan {
  const rows: PlannedRecord[] = [];
  const skipped: StagePlan["skipped"] = {
    short: 0,
    repeated: 0,
    already_staged: 0,
    before_since: 0,
    outside: 0,
    screened: {},
    received: 0,
  };
  const thirdParty = { seen: 0, pseudonymised: 0, in_grantable: 0 };
  const table = options.pseudonyms ?? newPseudonyms();
  const others = options.includeReceived === true ? ("external" as const) : options.others;
  const since = options.since === undefined ? undefined : Date.parse(options.since);
  if (since !== undefined && Number.isNaN(since))
    throw new Error(`since ${options.since} is not a time`);
  const seen = new Set<string>();
  for (const result of read.results) {
    const file: SourceMeta = result.source ?? {
      path: result.path,
      size: 0,
      mtime: null,
      sha256: "",
    };
    for (const raw of result.records.flatMap((r) => withAcceptance(r, options.identity))) {
      if (raw.text.trim() === "") continue;
      // Card TW22 folded into card TW23's rule: received words are core's
      // `external` kind, asked for by either option.
      const kind = ingestKind(raw.author, options.identity, others);
      const multi = MULTI_PARTY.has(raw.source);
      // Another person's typed message in a mail, calendar or chat source.
      const received = multi && ingestKind(raw.author, options.identity, "external") === "external";
      if (kind === undefined && !received) continue;
      const record = { ...raw, text: raw.text.trim() };
      if (multi) thirdParty.seen += thirdPartyIdentifiers(record.text, options.identity);
      if (kind === undefined) {
        skipped.received++;
        continue;
      }
      if (multi) {
        const r = redact(record.text, options.identity, table);
        record.text = r.text;
        thirdParty.pseudonymised += r.replaced;
      }
      if ([...record.text].length < options.minChars) {
        skipped.short++;
        continue;
      }
      if (since !== undefined && record.ts !== null && Date.parse(record.ts) < since) {
        skipped.before_since++;
        continue;
      }
      const screen = screenStaged(record.text);
      if (!screen.ok) {
        for (const k of screen.kinds) skipped.screened[k] = (skipped.screened[k] ?? 0) + 1;
        continue;
      }
      if (result.outside === true && !options.allowOutside) {
        skipped.outside++;
        continue;
      }
      // Pseudonyms' numbers left out of the key (card TW22's review fix pass),
      // so a paragraph a later batch numbers differently is not staged twice.
      const key = stagedKey(record.text);
      // The cache holds only rows staged as the person's own, never another
      // party's words, so a received row is not checked against it: a second
      // stage with --include-received stages its external rows again.
      if (kind === "import" && options.already.has(key)) {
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
        file,
        source: {
          class: "semantic",
          content: record.text,
          confidence: options.confidence,
          valid_from: record.ts ?? options.at,
          valid_to: record.valid_to ?? null,
          ttl: null,
          status: "candidate",
          provenance: { kind },
          ref: ingestRef({
            batch: options.batch,
            source: record.source,
            sha256: record.sha256,
            locator: record.locator,
          }),
        },
      });
    }
  }
  // A grantable row shows its words and its provenance reference, whose
  // locator names its file and place (card TW22's review fix pass): both count.
  for (const r of rows)
    if (r.source.provenance.kind === "import")
      thirdParty.in_grantable +=
        thirdPartyIdentifiers(r.source.content as string, options.identity) +
        thirdPartyIdentifiers(
          parseIngestRef(r.source.ref ?? "")?.locator ?? r.record.locator,
          options.identity,
        );
  return { rows, skipped, third_party: thirdParty };
}

/**
 * A record, and (card TW22's review fix pass) when it is a calendar event
 * another person organised that the person accepted (one of her ids among
 * its `accepted_by`, by core's `authorship`), her acceptance as her own
 * record beside it: the event's window and its count of attendees, and none
 * of the organiser's words, which stay the organiser's. `accepted_by` is
 * taken off both, so no attendee's address goes further.
 */
function withAcceptance(raw: IngestRecord, identity: OwnerIdentity): IngestRecord[] {
  const { accepted_by, ...record } = raw;
  if (accepted_by === undefined || record.kind !== "event" || record.ts === null) return [record];
  if (authorship(record.author, identity) !== "other-person") return [record];
  const hers = accepted_by.find(
    (a) => authorship({ role: "person", id: a, typed: true }, identity) === "own",
  );
  if (hers === undefined) return [record];
  const n = record.attendees ?? 0;
  const acceptance: IngestRecord = {
    ...record,
    record_id: `${record.record_id}#accepted`,
    author: { role: "person", id: hers, typed: true },
    text: `Accepted a calendar event from ${record.ts} to ${record.valid_to ?? record.ts}, with ${n} ${n === 1 ? "attendee" : "attendees"}.`,
    locator: `${record.locator}/accepted`,
  };
  return [acceptance, record];
}

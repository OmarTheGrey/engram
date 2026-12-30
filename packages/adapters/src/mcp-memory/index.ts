// The mcp-memory adapter (card A6 of the second absorb plan): the knowledge
// graph file of the MCP reference memory server, `@modelcontextprotocol/
// server-memory`, the memory most MCP users run.
//
// Ported from modelcontextprotocol/servers, src/memory/index.ts, version 2.2.1
// at c799c8552b0f27b7a33a7b9233773da144dddcf5 (licence in transition from MIT
// to Apache-2.0, both allowed by ADR 0037): the file format only, rewritten
// here; no code was copied. The format, as that server reads and writes it:
//
// - One JSON object per line, `\n` between lines; blank lines are skipped.
// - `{"type":"entity","name","entityType","observations":[strings]}` and
//   `{"type":"relation","from","to","relationType"}`, the modelled fields
//   first, then any member the server does not model, kept as it was.
// - Every other line (malformed JSON, a value that is not an object, an
//   entity or relation that fails validation, an unknown `type`) is kept
//   unchanged; the server writes them back after its own lines.
// - Every write takes `<file>.lock` by exclusive create, rewrites the whole
//   file into a temporary file in the same folder and renames it over the
//   memory file, keeping its permission bits.
//
// How Engram uses it:
//
// - An item the plane writes is one entity line, named `engram:<id>`, of
//   type `engram`, with no observations, and every item field under the one
//   extra member `engram`. The server keeps that member on every rewrite and
//   never shows it in a tool result, so the server's own read tools show the
//   entity's name and nothing of its content: what the item says reaches a
//   model only through the plane's read. Its key is `item/<id>`. An entity
//   whose `engram.id` is not its name (a copy, a rename) is refused, as the
//   files adapter refuses a renamed file (RV-ADP-1).
// - An observation or a relation the server (or a person) wrote lists as a
//   read-only item in the owner's person scope, as the files adapter lists a
//   Claude Code memory. Observations carry no ids, so the adapter derives a
//   stable ref from what identifies one in the server's own model: the key
//   `observation/<h>`, where h is the first 32 hex digits of sha256 over the
//   JSON array [entity name, observation text], and `relation/<h>` over
//   [from, relationType, to]. A ref survives reordering, other observations
//   added or deleted, a change of the entity's type and any rewrite by the
//   server; editing the text is a new observation (and adoption retracts the
//   old one). The server stores an observation once per entity, so one key is
//   one observation; a repeat written by hand lists once. The item's id is a
//   UUIDv7 derived from the file's identity and the key (`importedRecordId`).
// - Writing an item replaces its own line in place, keeping every member the
//   adapter does not write (the observations a client added, a `createdAt`,
//   their order), and every other line byte for byte (invalid UTF-8 and a
//   missing final newline included). Deleting removes its line, or, when a
//   client added observations or fields to it, only its `engram` member, so
//   the client's records stay. Lines the adapter cannot read are kept and
//   reported through `diagnostics()`.
//
// Lock and refusal rules follow the files adapter's (card A3, ../lock.ts):
// writes and deletes run one at a time per instance and hold `<file>.lock`,
// the very lock file the server takes, so neither ever rewrites the file
// over the other's change. A lock without an Engram holder record (the
// server's) is judged by its file time, stale after 30 s as the server
// judges it; the server refreshes its own every 15 s while it works. The
// memory file must be a regular file with one name: a symlink, a directory
// or a hard link is refused, as is a file this process may not write. No
// item field comes from the clock: an imported item's valid_from is the
// option's or the file's modification time, which `derivedFields` reports.
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { access, constants, lstat, mkdir, readdir, readFile, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import {
  type MemoryItem,
  MemoryItem as MemoryItemSchema,
  NotDeletableError,
  recordDigest,
  Scope,
} from "@engram/core";
import {
  type Adapter,
  type ConditionalDeleteOutcome,
  ForeignRefError,
  type StoreDiagnostic,
  type StoreRef,
  type StoreSurvey,
} from "../contract.ts";
import { atomicWrite, isMissing, isRecord, present } from "../fs-safe.ts";
import { createStoreLock, LOCK_WAIT_MS, type LockSeams } from "../lock.ts";
import { contentStamp, joined, placeOf, type StoreCheck } from "../stamps.ts";

/** The server's own stale bound for `<file>.lock` (30 s), so both judge a lock alike. */
export const MCP_MEMORY_LOCK_STALE_MS = 30_000;
/** The entity type of an item the plane wrote. */
export const ENGRAM_ENTITY_TYPE = "engram";
/** The version of this adapter's reader (card GV59d3): raise it when a file read before could now give other items. */
const READER = "mcp-memory/1";
const NAME_PREFIX = "engram:";

export interface McpMemoryAdapterOptions {
  /** The server's memory file, as MEMORY_FILE_PATH names it, for example `~/memory.jsonl`. */
  file: string;
  /** Matches `StoreRef.adapter`. Default `mcp-memory`. */
  name?: string;
  /** Person id whose graph this is; imported records get owner and scope `person:<owner>`. */
  owner: string;
  /** valid_from for imported records (ISO 8601, Z). Default: the file's modification time. */
  importValidFrom?: string;
  /** Confidence for imported records. Default 0.5: model-written, never reviewed. */
  importConfidence?: number;
  /** How long a write or delete waits for any one other writer holding the lock, in ms. Default 10 000. */
  lockWaitMs?: number;
  /**
   * Whether the adapter tells what changed (card GV59d3, ../stamps.ts): the
   * file is one unit, stamped by its bytes. Default `list`: it does not.
   */
  check?: StoreCheck;
  /** Test seams for the lock, never set in production (../lock.ts). */
  lockSeams?: LockSeams;
}

export interface McpMemoryAdapter extends Adapter {
  /** The lines the latest list, search or read could not read, by key. */
  diagnostics(): StoreDiagnostic[];
  /** `["valid_from"]` for an imported record whose valid_from is the file's modification time. */
  derivedFields(item: MemoryItem): (keyof MemoryItem)[];
  /** The conditional delete (card CDEL): under the lock the MCP memory server shares. */
  deleteIf(ref: StoreRef, expected: string): Promise<ConditionalDeleteOutcome>;
}

/** A ref key that names no record this adapter can hold. Refused on every attempt. */
export class UnknownMcpKeyError extends NotDeletableError {
  constructor(key: string) {
    super(
      `mcp-memory adapter: key ${JSON.stringify(key)} is not item/<id>, observation/<hash> or relation/<hash>`,
    );
  }
}

/** A write or delete aimed at a record the server or a person wrote: read-only, on every attempt. */
export class ReadOnlyRecordError extends NotDeletableError {
  constructor(what: string) {
    super(`mcp-memory adapter: ${what} was not written by Engram and is read-only`);
  }
}

/** The memory file is not a regular file with one name, or this process may not write it. */
export class UnsafeMemoryFileError extends NotDeletableError {
  constructor(file: string, why: string) {
    super(`mcp-memory adapter: ${file} ${why}`);
  }
}

const NEWLINE = Buffer.from("\n");
const KEY = /^(?:item\/[0-9a-f-]{36}|observation\/[0-9a-f]{32}|relation\/[0-9a-f]{32})$/;

const hex32 = (parts: readonly string[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** The key of an entity's observation: what names it in the server's model, the entity and the text. */
export const observationKey = (entity: string, observation: string) =>
  `observation/${hex32([entity, observation])}`;
/** The key of a relation: its three modelled fields, which the server matches exactly. */
export const relationKey = (from: string, relationType: string, to: string) =>
  `relation/${hex32([from, relationType, to])}`;

const caseless = (path: string) => (process.platform === "win32" ? path.toLowerCase() : path);

/** The file as imported ids name it: its real path, else its folder's real path and its name. */
export function memoryFileIdentity(file: string): string | undefined {
  const full = resolve(file);
  try {
    return caseless(realpathSync.native(full));
  } catch {
    try {
      return caseless(join(realpathSync.native(dirname(full)), basename(full)));
    } catch {
      return undefined;
    }
  }
}

function idOf(identity: string, key: string): string {
  const h = sha256(`engram/mcp-memory/${identity}\u0000${key}`);
  const variant = ((Number.parseInt(h.slice(3, 4), 16) & 0x3) | 0x8).toString(16);
  return `00000000-0000-7${h.slice(0, 3)}-${variant}${h.slice(4, 7)}-${h.slice(7, 19)}`;
}

/** The id of an imported record: a UUIDv7 with time zero from the file's identity and the key. */
export function importedRecordId(file: string, key: string): string {
  return idOf(memoryFileIdentity(file) ?? caseless(resolve(file)), key);
}

const isStrings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((s) => typeof s === "string");

/**
 * One line of the file as the adapter reads it: `text` decoded for parsing,
 * `raw` its bytes exactly as they were (invalid UTF-8 included), written back
 * unchanged; a line the adapter writes has no `raw`.
 */
type Line = { raw?: Buffer } & (
  | { text: string; kind: "item"; id: string; record: Record<string, unknown>; item: MemoryItem }
  /**
   * An entity named for an Engram item that is not that item's first valid
   * line: a later repeat, or one whose `engram` member no longer holds a
   * valid item. Never read; the item's next write replaces it and its delete
   * removes it, so a copy never outlives the item.
   */
  | { text: string; kind: "copy"; id: string; record: Record<string, unknown> }
  | { text: string; kind: "entity"; name: string; entityType: string; observations: string[] }
  | { text: string; kind: "relation"; from: string; to: string; relationType: string }
  /** Any other line, kept byte for byte; `entity` is its entity name when it has one. */
  | { text: string; kind: "kept"; entity?: string }
);

interface Graph {
  lines: Line[];
  diagnostics: StoreDiagnostic[];
  mtime: Date | undefined;
  /** The file ends with a newline, or is empty or missing (the server always ends one). */
  trailing: boolean;
}

/** Splits the file's text into lines, keeping each line's bytes (a `\r` included). */
function splitLines(bytes: Buffer): { lines: Buffer[]; trailing: boolean } {
  if (bytes.length === 0) return { lines: [], trailing: true };
  const lines: Buffer[] = [];
  let start = 0;
  for (let at = bytes.indexOf(0x0a); at !== -1; at = bytes.indexOf(0x0a, start)) {
    lines.push(bytes.subarray(start, at));
    start = at + 1;
  }
  const trailing = start === bytes.length;
  if (!trailing) lines.push(bytes.subarray(start));
  return { lines, trailing };
}

/** The members of an entity line the adapter does not write: its observations, or any other client field. */
const holdsOthers = (record: Record<string, unknown>) =>
  (Array.isArray(record.observations) && record.observations.length > 0) ||
  Object.keys(record).some(
    (k) => !["type", "name", "entityType", "observations", "engram"].includes(k),
  );

export function createMcpMemoryAdapter(options: McpMemoryAdapterOptions): McpMemoryAdapter {
  const name = options.name ?? "mcp-memory";
  const file = resolve(options.file);
  const dir = dirname(file);
  const base = basename(file);
  const person = `person:${options.owner}`;
  if (!Scope.safeParse(person).success) {
    throw new Error(
      `mcp-memory adapter: owner ${JSON.stringify(options.owner)} is not a person id`,
    );
  }
  const confidence = options.importConfidence ?? 0.5;
  let identity: string | undefined;
  const importedId = (key: string) => {
    identity ??= memoryFileIdentity(file);
    return idOf(identity ?? caseless(file), key);
  };
  let lastDiagnostics: StoreDiagnostic[] = [];
  let swept = false;

  let tail: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn, fn);
    tail = run.catch(() => undefined);
    return run;
  };
  const lock = createStoreLock({
    path: `${file}.lock`,
    waitMs: options.lockWaitMs ?? LOCK_WAIT_MS,
    label: "mcp-memory adapter",
    guards: "memory file",
    staleMs: MCP_MEMORY_LOCK_STALE_MS,
    seams: options.lockSeams,
  });
  /** This adapter's own temporary files (../fs-safe.ts): `.<file name>.<pid>.<n>.engram-tmp`. */
  const isOwnTemp = (entry: string) =>
    entry.startsWith(`.${base}.`) && /\.\d+\.\d+\.engram-tmp$/.test(entry);
  const locked = async <T>(fn: () => Promise<T>): Promise<T> => {
    await mkdir(dir, { recursive: true });
    return lock(async () => {
      if (!swept) {
        // Every writer holds the lock while its temporary file exists, so one
        // present now belongs to a writer that crashed (RV-ADP-10).
        for (const entry of await readdir(dir))
          if (isOwnTemp(entry)) await rm(join(dir, entry), { force: true });
        swept = true;
      }
      return fn();
    });
  };

  const keyOf = (ref: StoreRef) => {
    if (ref.adapter !== name) throw new ForeignRefError(name, ref);
    if (!KEY.test(ref.key)) throw new UnknownMcpKeyError(ref.key);
    return ref.key;
  };

  /** The file's text and mode, or undefined while it does not exist; refuses anything but a regular file with one name. */
  async function readBytes(): Promise<{ bytes: Buffer; mtime: Date; mode: number } | undefined> {
    let info: Awaited<ReturnType<typeof lstat>>;
    try {
      info = await lstat(file);
    } catch (e) {
      if (isMissing(e)) return undefined;
      throw e;
    }
    if (!info.isFile())
      throw new UnsafeMemoryFileError(
        file,
        "is not a regular file; symlinks and directories are never followed",
      );
    if (info.nlink > 1)
      throw new UnsafeMemoryFileError(
        file,
        "is a hard link (the file has more than one name) and is never read or replaced",
      );
    let bytes: Buffer;
    try {
      bytes = await readFile(file);
    } catch (e) {
      if (isMissing(e)) return undefined;
      throw e;
    }
    return { bytes, mtime: info.mtime, mode: info.mode & 0o777 };
  }

  /** Classifies one line; a line the adapter cannot read is kept, with a diagnostic when it looks broken. */
  function classify(text: string, n: number, diagnostics: StoreDiagnostic[]): Line {
    if (text.trim() === "") return { text, kind: "kept" };
    const broken = (key: string, reason: string, entity?: string): Line => {
      diagnostics.push({ key, reason: `line ${n + 1} ${reason}; kept unchanged` });
      return entity === undefined ? { text, kind: "kept" } : { text, kind: "kept", entity };
    };
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return broken(`line/${n + 1}`, "is not JSON");
    }
    if (!isRecord(value)) return broken(`line/${n + 1}`, "is not a JSON object");
    if (value.type === "entity") {
      const { name: entity, entityType, observations } = value;
      if (typeof entity !== "string" || typeof entityType !== "string" || !isStrings(observations))
        return broken(
          `line/${n + 1}`,
          "is an entity the server would not read",
          typeof entity === "string" ? entity : undefined,
        );
      if (Object.hasOwn(value, "engram")) {
        const engram = value.engram;
        const id = isRecord(engram) && typeof engram.id === "string" ? engram.id : undefined;
        const key = id !== undefined && KEY.test(`item/${id}`) ? `item/${id}` : `line/${n + 1}`;
        if (id === undefined || entity !== `${NAME_PREFIX}${id}`)
          return broken(
            key,
            `holds Engram item ${JSON.stringify(id)} under the entity ${JSON.stringify(entity)}, not the one its id names; a copy or a rename of an Engram entity is not read`,
            entity,
          );
        // Content nested thousands of levels deep runs the check out of stack
        // (card GV72): that line holds no item, and the file's others are read.
        let parsed: ReturnType<typeof MemoryItemSchema.safeParse> | undefined;
        try {
          parsed = MemoryItemSchema.safeParse({
            ...(engram as Record<string, unknown>),
            store_ref: { adapter: name, key },
          });
        } catch (e) {
          if (!(e instanceof RangeError)) throw e;
        }
        if (parsed?.success !== true) {
          diagnostics.push({
            key,
            reason: `line ${n + 1} does not hold a valid item: ${parsed?.error.message ?? "it is nested too deep to be checked"}`,
          });
          return { text, kind: "copy", id, record: value };
        }
        return { text, kind: "item", id, record: value, item: parsed.data };
      }
      return { text, kind: "entity", name: entity, entityType, observations };
    }
    if (value.type === "relation") {
      const { from, to, relationType } = value;
      if (typeof from !== "string" || typeof to !== "string" || typeof relationType !== "string")
        return broken(`line/${n + 1}`, "is a relation the server would not read");
      return { text, kind: "relation", from, to, relationType };
    }
    // A record of a type neither the server nor the adapter models: another client's, kept.
    return { text, kind: "kept" };
  }

  const loadGraph = async () => graphOf(await readBytes());

  function graphOf(
    read: Awaited<ReturnType<typeof readBytes>>,
  ): Graph & { mode: number | undefined } {
    const diagnostics: StoreDiagnostic[] = [];
    const split = splitLines(read?.bytes ?? Buffer.alloc(0));
    const lines = split.lines.map(
      (raw, n): Line => ({
        ...classify(raw.toString("utf8"), n, diagnostics),
        raw,
      }),
    );
    // One id lists once: a later line repeating an item is reported, never read.
    const seen = new Set<string>();
    for (const [n, line] of lines.entries()) {
      if (line.kind !== "item") continue;
      if (seen.has(line.id)) {
        diagnostics.push({
          key: `line/${n + 1}`,
          reason: `line ${n + 1} repeats Engram item ${line.id}; the first line is read`,
        });
        lines[n] = {
          text: line.text,
          raw: line.raw,
          kind: "copy",
          id: line.id,
          record: line.record,
        };
      } else seen.add(line.id);
    }
    return {
      lines,
      diagnostics,
      mtime: read?.mtime,
      mode: read?.mode,
      trailing: split.trailing,
    };
  }

  function imported(
    key: string,
    content: string,
    ref: string,
    hashed: readonly string[],
    mtime: Date | undefined,
  ): MemoryItem {
    return MemoryItemSchema.parse({
      id: importedId(key),
      class: "semantic",
      scope: person,
      owner: person,
      content,
      provenance: {
        kind: "import",
        ref,
        hash: `sha256:${sha256(JSON.stringify(hashed))}`,
        actor: "agent:mcp-memory",
      },
      confidence,
      valid_from: options.importValidFrom ?? (mtime ?? new Date(0)).toISOString(),
      valid_to: null,
      ttl: null,
      grants: [],
      version: 1,
      lineage: [],
      status: "active",
      store_ref: { adapter: name, key },
      schema_version: 1,
    });
  }

  /** Every item the graph holds: the plane's, then each observation and relation, one per key. */
  function itemsOf(graph: Graph): MemoryItem[] {
    const items = new Map<string, MemoryItem>();
    for (const line of graph.lines) {
      if (line.kind === "item") items.set(`item/${line.id}`, line.item);
      if (line.kind === "item" || line.kind === "entity") {
        const entity = line.kind === "item" ? `${NAME_PREFIX}${line.id}` : line.name;
        const type =
          line.kind === "item"
            ? String(line.record.entityType ?? ENGRAM_ENTITY_TYPE)
            : line.entityType;
        const observations =
          line.kind === "item" ? (line.record.observations as string[]) : line.observations;
        for (const observation of observations) {
          const key = observationKey(entity, observation);
          if (items.has(key)) continue;
          items.set(
            key,
            imported(
              key,
              `${entity}: ${observation}`,
              `mcp-memory/entity/${type}/${entity}`,
              [entity, type, observation],
              graph.mtime,
            ),
          );
        }
      }
      if (line.kind === "relation") {
        const key = relationKey(line.from, line.relationType, line.to);
        if (items.has(key)) continue;
        items.set(
          key,
          imported(
            key,
            `${line.from} ${line.relationType} ${line.to}`,
            `mcp-memory/relation/${line.relationType}`,
            [line.from, line.relationType, line.to],
            graph.mtime,
          ),
        );
      }
    }
    return [...items.values()];
  }

  async function all(): Promise<MemoryItem[]> {
    const graph = await loadGraph();
    lastDiagnostics = graph.diagnostics;
    return itemsOf(graph);
  }

  /**
   * Adapter.survey (card GV59d3): the file is one unit, stamped by its bytes
   * (one file is read and hashed in far less than its lines are parsed in), and
   * reading it gives every record it holds. A file that is no regular file is
   * a unit in doubt, whose read refuses it as `list` does.
   */
  const survey = joined(async (): Promise<StoreSurvey> => {
    const told = options.check === "stamps";
    const stamp = async () => {
      const read = await readBytes().catch(() => undefined);
      return read === undefined ? null : contentStamp(read.bytes);
    };
    return {
      ...(told ? { certain: true as const } : {}),
      basis: JSON.stringify([
        READER,
        placeOf(file),
        options.owner,
        options.importValidFrom ?? null,
        confidence,
      ]),
      units: (await present(file)) ? [{ key: base, stamp: told ? await stamp() : null }] : [],
      async read(keys) {
        if (!keys.includes(base)) return { units: [], diagnostics: [] };
        const read = await readBytes();
        if (read === undefined) return { units: [], diagnostics: [] };
        const graph = graphOf(read);
        return {
          units: [
            {
              key: base,
              stamp: told ? contentStamp(read.bytes) : null,
              items: itemsOf(graph),
            },
          ],
          diagnostics: graph.diagnostics,
        };
      },
    };
  });

  /** Search's rule over a content alone (Adapter.matches). */
  const matches = (content: MemoryItem["content"], query: string): boolean => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const text = (typeof content === "string" ? content : JSON.stringify(content)).toLowerCase();
    return terms.every((t) => text.includes(t));
  };

  /** Rewrites the file from `lines`, atomically, keeping its permission bits, as the server saves it. */
  async function save(lines: Line[], graph: Graph & { mode: number | undefined }): Promise<void> {
    const { mode } = graph;
    if (mode !== undefined) {
      try {
        await access(file, constants.W_OK);
      } catch (e) {
        if (!isMissing(e))
          throw new UnsafeMemoryFileError(
            file,
            "is read-only to this process and is never replaced",
          );
      }
    }
    // Every line as it was read, the adapter's own as written; a final newline
    // only where the file had one, or where it was empty (as the server ends it).
    const parts: Buffer[] = [];
    for (const [n, l] of lines.entries()) {
      if (n > 0) parts.push(NEWLINE);
      parts.push(l.raw ?? Buffer.from(l.text, "utf8"));
    }
    if (lines.length > 0 && graph.trailing) parts.push(NEWLINE);
    await atomicWrite(file, dir, base, Buffer.concat(parts), mode);
  }

  /**
   * Removes item `id`'s lines and saves the file, unless it holds none: a
   * line a client added observations or fields to keeps them, only the
   * item's `engram` member leaving. Called under the lock.
   */
  async function removeItem(
    graph: Graph & { mode: number | undefined },
    id: string,
  ): Promise<void> {
    let changed = false;
    const kept: Line[] = [];
    for (const line of graph.lines) {
      if (!((line.kind === "item" || line.kind === "copy") && line.id === id)) {
        kept.push(line);
        continue;
      }
      changed = true;
      // Observations a client added and its own fields are records of
      // their own: only the item leaves, as its `engram` member.
      if (holdsOthers(line.record)) {
        const { engram: _item, ...rest } = line.record;
        kept.push({ text: JSON.stringify(rest), kind: "kept" });
      }
    }
    if (changed) await save(kept, graph);
  }

  /** The line of an imported record or a foreign entity an item's write or delete would collide with. */
  function collision(graph: Graph, id: string): string | undefined {
    const own = `${NAME_PREFIX}${id}`;
    const valid = graph.lines.some((l) => l.kind === "item" && l.id === id);
    for (const line of graph.lines)
      if (
        (line.kind === "entity" && line.name === own) ||
        (line.kind === "kept" && line.entity === own && !valid)
      )
        return `the entity ${JSON.stringify(own)}`;
    for (const item of itemsOf(graph))
      if (item.id === id && item.store_ref?.key !== `item/${id}`)
        return `the record ${item.store_ref?.key}`;
    return undefined;
  }

  const adapter: McpMemoryAdapter = {
    name,
    capabilities: {
      native_validity: false,
      native_history: false,
      // The server's search_nodes is outside the plane; `search` below is the adapter's own scan.
      native_search: false,
      native_graph: false,
      atomic_conditional_delete: true,
    },
    diagnostics: () => lastDiagnostics.map((d) => ({ ...d })),
    derivedFields: (item) =>
      options.importValidFrom === undefined &&
      item.store_ref?.adapter === name &&
      !item.store_ref.key.startsWith("item/")
        ? ["valid_from"]
        : [],
    write(item) {
      return serial(() =>
        locked(async () => {
          const key = `item/${item.id}`;
          if (!KEY.test(key)) throw new UnknownMcpKeyError(key);
          const graph = await loadGraph();
          const clash = collision(graph, item.id);
          if (clash !== undefined) throw new ReadOnlyRecordError(clash);
          const ref: StoreRef = { adapter: name, key };
          const { store_ref: _ref, ...fields } = item;
          const mine = (l: Line) => (l.kind === "item" || l.kind === "copy") && l.id === item.id;
          // The item's valid line, else its first copy, is replaced; any other copy goes.
          const valid = graph.lines.findIndex((l) => l.kind === "item" && l.id === item.id);
          const first = valid === -1 ? graph.lines.findIndex(mine) : valid;
          const lines: Line[] = [];
          for (const [n, line] of graph.lines.entries()) {
            if (n === first && (line.kind === "item" || line.kind === "copy")) {
              // Every member keeps its place and value but `engram`: a client's
              // observations, its own fields, the entity type it may have set.
              lines.push({
                text: JSON.stringify({ ...line.record, engram: fields }),
                kind: "kept",
              });
            } else if (!mine(line)) lines.push(line);
          }
          if (first === -1) {
            const text = JSON.stringify({
              type: "entity",
              name: `${NAME_PREFIX}${item.id}`,
              entityType: ENGRAM_ENTITY_TYPE,
              observations: [],
              engram: fields,
            });
            lines.push({ text, kind: "kept" });
          }
          await save(lines, graph);
          return ref;
        }),
      );
    },
    async read(ref) {
      const key = keyOf(ref);
      const graph = await loadGraph();
      lastDiagnostics = graph.diagnostics;
      return itemsOf(graph).find((i) => i.store_ref?.key === key);
    },
    async delete(ref) {
      const key = keyOf(ref);
      return serial(() =>
        locked(async () => {
          const graph = await loadGraph();
          if (!key.startsWith("item/")) {
            if (itemsOf(graph).some((i) => i.store_ref?.key === key))
              throw new ReadOnlyRecordError(`the record ${key}`);
            return;
          }
          await removeItem(graph, key.slice("item/".length));
        }),
      );
    },
    // Card CDEL (ADR 0059): the compare and the rewrite run under the lock
    // the MCP memory server takes for its own writes, so neither the server
    // nor another Engram writer changes the file between them. A hand edit
    // of the file that takes no lock is lost there, as under every write.
    async deleteIf(ref, expected) {
      const key = keyOf(ref);
      return serial(() =>
        locked(async (): Promise<ConditionalDeleteOutcome> => {
          const graph = await loadGraph();
          const current = itemsOf(graph).find((i) => i.store_ref?.key === key);
          if (current === undefined) {
            // No readable item, but lines that copy the id (one whose item
            // does not parse, a repeat) are never listed, so never judged:
            // they go as the plain delete takes them (review finding CDEL-9).
            const id = key.startsWith("item/") ? key.slice("item/".length) : undefined;
            if (id !== undefined && graph.lines.some((l) => l.kind === "copy" && l.id === id))
              await removeItem(graph, id);
            return "absent";
          }
          if (!key.startsWith("item/")) throw new ReadOnlyRecordError(`the record ${key}`);
          if (recordDigest(current) !== expected) return "changed";
          await removeItem(graph, key.slice("item/".length));
          return "deleted";
        }),
      );
    },
    ...((options.check ?? "list") === "list" ? {} : { survey }),
    matches,
    async list(scope) {
      return (await all()).filter((i) => i.scope === scope);
    },
    async search(query, scopeFilter) {
      if (scopeFilter.length === 0) return [];
      return (await all()).filter(
        (i) => scopeFilter.includes(i.scope) && matches(i.content, query),
      );
    },
  };
  return adapter;
}

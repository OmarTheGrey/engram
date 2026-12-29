// The files adapter (card A3, ADR 0013): a folder of Markdown in the Claude
// Code auto-memory layout. One memory per file, YAML frontmatter with Claude
// Code's `name`, `description` and `metadata.type`, and the body after it.
//
// An item the plane writes is `<id>.md`: the body is its content and the
// frontmatter adds every other item field under the one key `engram`, so a
// read returns the exact item. An Engram file is tied to its name: one whose
// `engram.id` is not its file name (a copy, a rename, a file written by hand)
// is refused, so one id never lists twice (card RV3, RV-ADP-1). A file with
// no `engram` key is a memory Claude Code (or a person) wrote; it lists as a
// read-only item with the defaults in `importedItem` below, under an id
// derived from the folder and the file name (`importedItemId`), so two
// folders' files of one name are two items (RV-ADP-2).
//
// MEMORY.md is Claude Code's alone (RV-ADP-3). Claude Code loads its first
// 200 lines into every session by itself, outside the plane's read filter,
// so the adapter never lists an Engram item there, never reads it and never
// changes it. Engram's item files are reached only through the plane, or by
// a file tool, which the no-bypass hook blocks inside the folder (ADR 0014).
//
// This adapter does file I/O. No item field comes from
// the clock: an imported item's valid_from comes from the options or the
// file's mtime. Only the folder lock reads the wall clock (see below). An
// mtime-derived valid_from is reported by `derivedFields`, so adoption does
// not take a touched file for a new version (ADR 0013 amendments, round 2).
//
// What it never does (review fix pass, ADR 0013 amendments):
// - Read or replace anything that is not a regular file with one name,
//   directly inside the root: a symlink, junction, directory or device, and a
//   hard link (a file with more than one name, any of which may be outside
//   the root; the link count cannot say which), is skipped by list and search
//   and refused by read, write and delete. MEMORY.md is never touched.
// - Let one malformed file break the folder: list and search skip it and
//   report it through `diagnostics()`; a read of it still throws.
// - Depend on the file system's case rules: keys match directory entries
//   exactly, item ids must be lowercase, and a write is refused when a file
//   whose name differs only in case exists.
// - Leave half a write: an item file is replaced by one atomic rename.
// - Race another adapter instance or process: every write and delete holds
//   the lock file `.engram.lock` in the root, and temporary files have unique
//   names. A temporary file (`.<key>.<pid>.<n>.engram-tmp`) found while the
//   lock is held is a crashed writer's, since every writer holds the lock
//   while its own exists; the first write or delete of an instance removes
//   them (RV-ADP-10).
// - Take a refusal no retry can change for a transient failure: a delete
//   refused for an unsafe key, a file that is not a regular file with one
//   name, a file that does not hold a valid Engram item, or a memory Claude
//   Code wrote throws a NotDeletableError (RV-ADP-5).
//
// The lock (pid, host, token and time of its holder; stale when its pid is
// dead on this machine or it is older than LOCK_STALE_MS) is shared with the
// Letta adapter and documented in ../lock.ts.
import { createHash } from "node:crypto";
import { type Dirent, realpathSync } from "node:fs";
import { lstat, mkdir, open, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  type MemoryItem,
  MemoryItem as MemoryItemSchema,
  NotDeletableError,
  recordDigest,
  Scope,
} from "@engram/core";
import { stringify as stringifyYaml } from "yaml";
import {
  type Adapter,
  type ConditionalDeleteOutcome,
  ForeignRefError,
  type StoreRef,
  type StoreSurvey,
  type StoreUnitRead,
} from "../contract.ts";
import { readFrontmatter } from "../frontmatter.ts";
import {
  atomicWrite,
  isMissing,
  isRecord,
  markGone,
  moveAside,
  present,
  readTombstone,
  recoverTombstones,
  restoreTombstone,
} from "../fs-safe.ts";
import { createStoreLock, LOCK_STALE_MS, LOCK_WAIT_MS, type LockSeams } from "../lock.ts";
import {
  atOnce,
  contentStamp,
  contentStamps,
  joined,
  keepsChangeTimes,
  perFolder,
  placeOf,
  Stamper,
  type StampSeams,
  type StoreCheck,
} from "../stamps.ts";

export { LOCK_STALE_MS };

export interface FilesAdapterOptions {
  /** The memory folder, for example `~/.claude/projects/<project>/memory`. */
  root: string;
  /** Matches `StoreRef.adapter`. Default `files`. */
  name?: string;
  /** Person id whose folder this is; imported files get owner and scope `person:<owner>`. */
  owner: string;
  /** valid_from for imported files (ISO 8601, Z). Default: each file's modification time. */
  importValidFrom?: string;
  /** Confidence for imported files. Default 0.5: model-written, never reviewed. */
  importConfidence?: number;
  /**
   * How long a write or delete waits for any one other writer holding the
   * lock, in ms; each new acquisition (another instance's token or a new
   * start time) starts it again. Default 10 000.
   */
  lockWaitMs?: number;
  /**
   * Whether the adapter tells what changed (card GV59d3, ../stamps.ts).
   * Default `list`: it does not, and the folder is listed whole.
   */
  check?: StoreCheck;
  /** Test seams of the stamps, never set in production. */
  stampSeams?: StampSeams;
  /**
   * Test seams for the folder lock, never set in production: the defaults are
   * the wall clock and no-ops. They exist so tests can stage the races the
   * lock guards against (a holder outliving the stale bound, two waiters
   * breaking one lock) deterministically.
   */
  lockSeams?: FilesLockSeams;
  /**
   * Test seam, never set in production: runs inside `deleteIf` after its
   * compare under the lock and before it moves the file aside, so a test can
   * stage a writer that ignores the lock there (card CDEL).
   */
  beforeMoveAside?: () => Promise<void>;
  /**
   * Test seam, never set in production: runs inside `deleteIf` just after it
   * moved the file aside, so a test can stage a writer that recreates the
   * file there (review finding CDEL-2).
   */
  afterMoveAside?: () => Promise<void>;
  /**
   * Test seam, never set in production: runs inside `deleteIf` just after it
   * marked the judged file gone and before it removes it, so a test can stop
   * the process there or make the removal fail (verification findings V-3
   * and V-4).
   */
  afterMarkGone?: (gone: string) => Promise<void>;
}

/** See `FilesAdapterOptions.lockSeams`. */
export type FilesLockSeams = LockSeams;

/** A folder entry that list or search skipped, and why. */
export interface FileDiagnostic {
  key: string;
  reason: string;
}

export interface FilesAdapter extends Adapter {
  /** The entries the latest list or search skipped (malformed, or not a regular file), by key. */
  diagnostics(): FileDiagnostic[];
  /**
   * `["valid_from"]` for a file without Engram metadata whose valid_from the
   * adapter took from the file's modification time (no `importValidFrom`),
   * as the latest list, search or read of its key found it; otherwise none.
   */
  derivedFields(item: MemoryItem): (keyof MemoryItem)[];
  /** The conditional delete (card CDEL): under the folder lock, by an atomic rename aside. */
  deleteIf(ref: StoreRef, expected: string): Promise<ConditionalDeleteOutcome>;
}

/**
 * A store_ref key that is not a plain Markdown file name, or not a regular
 * file with one name, inside the root. A NotDeletableError: a delete aimed at
 * it is refused on every attempt, not just now (RV-ADP-5).
 */
export class UnsafeKeyError extends NotDeletableError {
  constructor(key: string, why = "is not a memory file name inside the root") {
    super(`files adapter: key ${JSON.stringify(key)} ${why}`);
  }
}

/**
 * A memory file whose frontmatter does not parse or that does not hold a
 * valid item, or an Engram file naming another item than its file name. A
 * NotDeletableError: the plane never removes a file it cannot read as its
 * own (RV-ADP-5).
 */
export class UnreadableItemError extends NotDeletableError {
  constructor(key: string, why: string) {
    super(`files adapter: ${key} ${why}`);
  }
}

/**
 * A write or delete aimed at a memory file Engram did not write. A
 * NotDeletableError, so erasure takes the refusal as permanent rather than
 * waiting for the store to recover.
 */
export class ReadOnlyItemError extends NotDeletableError {
  constructor(key: string) {
    super(`files adapter: ${key} has no Engram metadata and is read-only`);
  }
}

/** Claude Code's index: never an item, never read or changed (RV-ADP-3). */
const INDEX = "MEMORY.md";
const LOCK = ".engram.lock";
/** A temporary file atomicWrite names (../fs-safe.ts): `.<key>.<pid>.<n>.engram-tmp`. */
const TEMP = /^\..+\.\d+\.\d+\.engram-tmp$/;
const NOT_REGULAR =
  "is not a regular file inside the root; symlinks, directories and devices are never followed";
const HARD_LINKED =
  "is a hard link (the file has more than one name, maybe outside the root) and is never read or replaced";
const CLAUDE_TYPES = ["user", "feedback", "project", "reference"] as const;
type ContentFormat = "text" | "json" | "skill";

/**
 * The folder as imported ids name it: its real path where it exists, else the
 * resolved one, without case on Windows, so two spellings of one folder give
 * one identity and two folders never share one.
 */
export function folderIdentity(root: string): string {
  return realIdentity(root) ?? caseless(resolve(root));
}

const caseless = (path: string) => (process.platform === "win32" ? path.toLowerCase() : path);

/** The folder's identity from its real path; undefined while it does not exist or cannot be read. */
function realIdentity(root: string): string | undefined {
  try {
    return caseless(realpathSync.native(resolve(root)));
  } catch {
    return undefined;
  }
}

/**
 * The id of an imported file: a UUIDv7 derived from its folder and its file
 * name, so it survives edits to the file, and one file name in two folders
 * (two members' `user_role.md`) is two items (card RV3, RV-ADP-2). Its time
 * field is zero, so imported items sort before every item the plane wrote;
 * the other 74 bits come from sha256 of the folder's identity
 * (`folderIdentity`) and the key. Moving the folder changes the ids of its
 * imported files.
 */
export function importedItemId(root: string, key: string): string {
  return idOf(folderIdentity(root), key);
}

function idOf(folder: string, key: string): string {
  const h = createHash("sha256").update(`engram/files/${folder}\u0000${key}`).digest("hex");
  const variant = ((Number.parseInt(h.slice(3, 4), 16) & 0x3) | 0x8).toString(16);
  return `00000000-0000-7${h.slice(0, 3)}-${variant}${h.slice(4, 7)}-${h.slice(7, 19)}`;
}

/**
 * The version of this adapter's reader, part of a survey's basis (card
 * GV59d3). Raise it when a file read before could now give another item, so
 * that every file is read again once.
 */
const READER = "files/1";

/** A name of letters, digits and the marks no rule refuses: most of them, told without a walk of each. */
const PLAIN_NAME = /^[\w. -]+$/;

/** Plain file name, `.md`, not hidden, not the index, nothing Windows would reinterpret. */
function checkKey(key: string): string {
  const bad =
    !key.toLowerCase().endsWith(".md") ||
    key.startsWith(".") ||
    key.toLowerCase() === INDEX.toLowerCase() ||
    (!PLAIN_NAME.test(key) && [...key].some((c) => c < " " || '/\\:*?"<>|'.includes(c)));
  if (bad) throw new UnsafeKeyError(key);
  return key;
}

const isMemoryFile = (name: string) => {
  try {
    checkKey(name);
    return true;
  } catch {
    return false;
  }
};

/** Splits `---` frontmatter from the body; the body keeps every byte after the closing line. */
function splitFrontmatter(text: string): { front: string | undefined; body: string } {
  const open = /^---\r?\n/.exec(text);
  if (!open) return { front: undefined, body: text };
  const close = /\r?\n---\r?(?:\n|$)/g;
  close.lastIndex = open[0].length - 1 - (open[0].endsWith("\r\n") ? 1 : 0);
  const end = close.exec(text);
  if (!end) return { front: undefined, body: text };
  return {
    front: text.slice(open[0].length, Math.max(open[0].length, end.index)),
    body: text.slice(end.index + end[0].length),
  };
}

const textOf = (content: MemoryItem["content"]) =>
  typeof content === "string"
    ? content
    : "body" in content && typeof content.body === "string"
      ? content.body
      : JSON.stringify(content);

/**
 * Claude Code's `name`: the first non-empty line of the content, without
 * heading marks, at most 60 code points (a surrogate pair is never split) and
 * always well-formed UTF-16, so the frontmatter never gains a replacement character.
 */
function titleOf(item: MemoryItem): string {
  const line = textOf(item.content)
    .split(/\r?\n/)
    .map((l) => l.replace(/^#+\s*/, "").trim())
    .find(Boolean);
  const title = (line ?? item.id).replace(/[[\]]/g, "").replace(/\s+/g, " ").toWellFormed();
  const points = [...title];
  return points.length > 60 ? `${points.slice(0, 60).join("").trimEnd()}...` : title;
}

const hookOf = (item: MemoryItem) =>
  `${item.class} memory in ${item.scope}, version ${item.version}`;

/** Engram scope to Claude Code type: a person's or role's memory is `user`, a shared one `project`. */
const claudeTypeOf = (scope: string) =>
  scope.startsWith("person:") || scope.startsWith("role:") ? "user" : "project";

/**
 * The file for an item. Text and skill bodies are written as they are; a
 * body that is not well-formed UTF-16 (a lone surrogate) would lose that
 * code unit in UTF-8, so such content is stored as JSON, which escapes it.
 */
function serialise(item: MemoryItem): string {
  const { content, store_ref: _ref, ...fields } = item;
  let format: ContentFormat;
  let body: string;
  const engram: Record<string, unknown> = { ...fields };
  if (typeof content === "string" && content.isWellFormed()) {
    format = "text";
    body = content;
  } else if (item.class === "procedural" && item.content.body.isWellFormed()) {
    format = "skill";
    body = item.content.body;
    engram.tools = item.content.tools;
  } else {
    format = "json";
    body = JSON.stringify(content, null, 2);
  }
  engram.content_format = format;
  const front = stringifyYaml(
    {
      name: titleOf(item),
      description: hookOf(item),
      metadata: { type: claudeTypeOf(item.scope) },
      engram,
    },
    { lineWidth: 0 },
  );
  return `---\n${front}---\n${body}`;
}

interface Loaded {
  item: MemoryItem;
  engram: boolean;
}

/**
 * Whether `item` matches `query` as the folder's search matches it: every
 * whitespace-separated term of the query, lowercased, is in the content's
 * text (a structured content's JSON), lowercased. The empty query matches
 * every item. Shared with the sealing wrapper (sealed.ts), which matches the
 * opened content.
 */
export function matchesFilesQuery(item: MemoryItem, query: string): boolean {
  return contentMatches(item.content, query);
}

/** matchesFilesQuery's rule over a content alone (Adapter.matches, card GV59d3). */
export function contentMatches(content: MemoryItem["content"], query: string): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text = (typeof content === "string" ? content : JSON.stringify(content)).toLowerCase();
  return terms.every((t) => text.includes(t));
}

export function createFilesAdapter(options: FilesAdapterOptions): FilesAdapter {
  const name = options.name ?? "files";
  const root = options.root;
  const person = `person:${options.owner}`;
  if (!Scope.safeParse(person).success) {
    throw new Error(`files adapter: owner ${JSON.stringify(options.owner)} is not a person id`);
  }
  const confidence = options.importConfidence ?? 0.5;
  /**
   * The folder's identity, kept once its real path is known: never a
   * resolved path taken while the folder did not exist yet, which could
   * differ from the real one through a junction or symlink (review fix pass,
   * RV3-6). Moving the folder while an instance is open keeps the old ids
   * until the instance is reopened.
   */
  let folderId: string | undefined;
  const importedId = (key: string) => {
    folderId ??= realIdentity(root);
    return idOf(folderId ?? folderIdentity(root), key);
  };
  let lastDiagnostics: FileDiagnostic[] = [];
  /** Whether this instance has removed crashed writers' temporary files yet. */
  let swept = false;
  /** Keys whose valid_from the latest load took from the file's modification time. */
  const mtimeDerived = new Set<string>();

  // Writes and deletes run one at a time within this instance, and hold the
  // folder's lock file against other instances and processes, so a write's
  // checks of the folder and its rename never interleave with another's.
  let tail: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(fn, fn);
    tail = run.catch(() => undefined);
    return run;
  };

  // The folder lock (../lock.ts).
  const lock = createStoreLock({
    path: join(root, LOCK),
    waitMs: options.lockWaitMs ?? LOCK_WAIT_MS,
    label: "files adapter",
    guards: "folder",
    seams: options.lockSeams,
  });
  const locked = async <T>(fn: () => Promise<T>): Promise<T> => {
    await mkdir(root, { recursive: true });
    return lock(async () => {
      if (!swept) {
        // Every writer holds the lock while its temporary file exists, so one
        // present now belongs to a writer that crashed (RV-ADP-10).
        for (const e of await entries())
          if (e.isFile() && TEMP.test(e.name)) await rm(join(root, e.name), { force: true });
        swept = true;
      }
      // What a stopped conditional delete left (card CDEL): a record moved
      // aside and never judged goes back, one judged gone is removed. On
      // every locked call, so a long-lived instance (engram serve, mcp)
      // recovers another process's leftovers too (review finding CDEL-6).
      await recoverTombstones(root, isMemoryFile);
      return fn();
    });
  };

  const keyOf = (ref: StoreRef) => {
    if (ref.adapter !== name) throw new ForeignRefError(name, ref);
    return checkKey(ref.key);
  };

  /** The defaults for a file without Engram metadata (documented in the card A3 log entry). */
  function importedItem(key: string, bytes: Buffer, mtime: Date, meta: unknown, body: string) {
    const declared = isRecord(meta)
      ? ((isRecord(meta.metadata) ? meta.metadata.type : undefined) ?? meta.type)
      : undefined;
    const type = CLAUDE_TYPES.find((t) => t === declared) ?? "untyped";
    return {
      id: importedId(key),
      // Every Claude Code type is a standing fact or rule, none an event record
      // or a replay-validated procedure, so all four import as semantic.
      class: "semantic",
      scope: person,
      owner: person,
      content: body.trim(),
      provenance: {
        kind: "import",
        ref: `claude-code-memory/${type}/${key}`,
        hash: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
        actor: "agent:claude-code",
      },
      confidence,
      valid_from: options.importValidFrom ?? mtime.toISOString(),
      valid_to: null,
      ttl: null,
      grants: [],
      version: 1,
      lineage: [],
      status: "active",
      store_ref: { adapter: name, key },
      schema_version: 1,
    };
  }

  function engramItem(key: string, engram: unknown, body: string): unknown {
    if (!isRecord(engram)) return engram;
    const { content_format: format, tools, ...fields } = engram;
    // An Engram file is named by its item id: a copy or a rename is refused,
    // as the Letta adapter's parseItem refuses one (RV-ADP-1).
    if (`${String(fields.id)}.md` !== key) {
      throw new UnreadableItemError(
        key,
        `holds Engram item ${JSON.stringify(fields.id)}, not the item its name says; an Engram file is named by its item id, so a copy or a rename of one is not read`,
      );
    }
    let content: unknown = body;
    if (format === "skill") content = { body, tools };
    else if (format === "json") {
      try {
        content = JSON.parse(body);
      } catch (e) {
        throw new UnreadableItemError(
          key,
          `has a JSON body that does not parse: ${(e as Error).message}`,
        );
      }
    }
    return { ...fields, content, store_ref: { adapter: name, key } };
  }

  /** The folder's entries; none when the folder does not exist yet. */
  async function entries(): Promise<Dirent[]> {
    try {
      return await readdir(root, { withFileTypes: true });
    } catch (e) {
      if (isMissing(e)) return [];
      throw e;
    }
  }

  /** The entry named exactly `key`, whatever the file system's case rules. */
  const entryNamed = async (key: string) => (await entries()).find((e) => e.name === key);

  /**
   * Reads one memory file; undefined if it vanished. Throws for
   * anything that is not a regular file directly in the root, checked on the
   * entry (`regular`), on the path (lstat) and on the opened handle, so a
   * symlink swapped in between is caught too.
   */
  async function bytesNow(
    key: string,
    regular: boolean,
  ): Promise<{ bytes: Buffer; mtime: Date } | undefined> {
    if (!regular) throw new UnsafeKeyError(key, NOT_REGULAR);
    const path = join(root, key);
    let handle: Awaited<ReturnType<typeof open>>;
    try {
      handle = await open(path, "r");
    } catch (e) {
      if (isMissing(e)) return undefined;
      throw e;
    }
    try {
      const [opened, link] = await Promise.all([handle.stat(), lstat(path)]);
      if (
        !opened.isFile() ||
        !link.isFile() ||
        opened.ino !== link.ino ||
        opened.dev !== link.dev
      ) {
        throw new UnsafeKeyError(key, NOT_REGULAR);
      }
      if (opened.nlink > 1 || link.nlink > 1) throw new UnsafeKeyError(key, HARD_LINKED);
      return { bytes: await handle.readFile(), mtime: opened.mtime };
    } finally {
      await handle.close();
    }
  }

  /** The item in the file `entry` names, now; undefined if it vanished. */
  async function loadEntry(entry: Dirent): Promise<Loaded | undefined> {
    const read = await bytesNow(entry.name, entry.isFile());
    return read && parseFile(entry.name, read.bytes, read.mtime);
  }

  /** One memory file's bytes as the item it holds; throws when they hold none. */
  function parseFile(key: string, bytes: Buffer, mtime: Date): Loaded {
    const { front, body } = splitFrontmatter(bytes.toString("utf8"));
    let meta: unknown;
    try {
      meta = front === undefined ? undefined : readFrontmatter(front);
    } catch (e) {
      throw new UnreadableItemError(key, `has unreadable frontmatter: ${(e as Error).message}`);
    }
    const engram = isRecord(meta) && "engram" in meta;
    if (!engram && options.importValidFrom === undefined) mtimeDerived.add(key);
    else mtimeDerived.delete(key);
    const candidate =
      isRecord(meta) && "engram" in meta
        ? engramItem(key, meta.engram, body)
        : importedItem(key, bytes, mtime, meta, body);
    const parsed = MemoryItemSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new UnreadableItemError(key, `does not hold a valid item: ${parsed.error.message}`);
    }
    return { item: parsed.data, engram };
  }

  async function load(key: string): Promise<Loaded | undefined> {
    const entry = await entryNamed(key);
    return entry ? loadEntry(entry) : undefined;
  }

  /** The folder's memory files by name: the order of `list`, `search` and `survey`. */
  const memoryFiles = async (): Promise<Dirent[]> =>
    (await entries())
      .filter((e) => isMemoryFile(e.name))
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  /** Every readable memory file; the others are skipped and recorded for `diagnostics()`. */
  async function all(): Promise<MemoryItem[]> {
    const skipped: FileDiagnostic[] = [];
    // Many at once, and what each gave taken in the folder's order.
    const read = await atOnce(await memoryFiles(), async (entry) => {
      try {
        return { item: (await loadEntry(entry))?.item };
      } catch (e) {
        return { skipped: { key: entry.name, reason: (e as Error).message } };
      }
    });
    const items: MemoryItem[] = [];
    for (const r of read)
      if (r.skipped !== undefined) skipped.push(r.skipped);
      else if (r.item !== undefined) items.push(r.item);
    lastDiagnostics = skipped;
    return items;
  }

  /** The folder's files are `<base><name>`: joined once, not for each of thousands. */
  const base = join(root, "x").slice(0, -1);
  const place = perFolder(root, placeOf);
  const trusted = perFolder(root, options.stampSeams?.trusted ?? keepsChangeTimes);

  /** Adapter.survey (card GV59d3): each memory file with its stamp, and the files asked for read. */
  const survey = joined(async (): Promise<StoreSurvey> => {
    const files = (await memoryFiles()).map((e) => ({
      key: e.name,
      path: base + e.name,
      regular: e.isFile(),
    }));
    const asked = options.check === "stamps";
    const byBytes = asked ? await contentStamps(files, options.stampSeams) : undefined;
    const stamps =
      asked && byBytes === undefined
        ? new Stamper(root, { ...options.stampSeams, trusted })
        : undefined;
    const given = byBytes ?? (await stamps?.all(files.map((f) => f.path)));
    const irregular = new Set(files.filter((f) => !f.regular).map((f) => f.key));
    return {
      ...(byBytes === undefined ? {} : { certain: true as const }),
      basis: JSON.stringify([
        READER,
        place(),
        options.owner,
        options.importValidFrom ?? null,
        confidence,
      ]),
      units: files.map((f, i) => ({ key: f.key, stamp: (f.regular && given?.[i]) || null })),
      async read(keys) {
        const read = await atOnce(
          keys,
          async (key): Promise<StoreUnitRead | FileDiagnostic | null> => {
            const path = base + key;
            const began = stamps?.now() ?? 0;
            const before = stamps?.of(path) ?? null;
            try {
              const got = await bytesNow(key, !irregular.has(key));
              if (got === undefined) return null;
              const { item } = parseFile(key, got.bytes, got.mtime);
              const stamp =
                byBytes === undefined
                  ? (stamps?.good(path, before, began) ?? null)
                  : contentStamp(got.bytes);
              return { key, stamp, items: [item] };
            } catch (e) {
              return { key, reason: (e as Error).message };
            }
          },
        );
        const units: StoreUnitRead[] = [];
        const diagnostics: FileDiagnostic[] = [];
        for (const r of read) {
          if (r === null) continue;
          if ("items" in r) units.push(r);
          else {
            diagnostics.push(r);
            units.push({ key: r.key, stamp: null, items: [] });
          }
        }
        return { units, diagnostics };
      },
    };
  });

  const adapter: FilesAdapter = {
    name,
    capabilities: {
      native_validity: false,
      native_history: false,
      // A folder searches nothing itself; `search` below is the adapter's own scan.
      native_search: false,
      native_graph: false,
      atomic_conditional_delete: true,
    },
    diagnostics: () => lastDiagnostics.map((d) => ({ ...d })),
    derivedFields: (item) =>
      item.store_ref?.adapter === name && mtimeDerived.has(item.store_ref.key)
        ? ["valid_from"]
        : [],
    write(item) {
      return serial(() =>
        locked(async () => {
          const key = checkKey(`${item.id}.md`);
          if (item.id !== item.id.toLowerCase()) {
            throw new UnsafeKeyError(
              key,
              "has uppercase letters; item ids must be lowercase so that no two keys name one file on a case-insensitive file system",
            );
          }
          const folder = await entries();
          const imported = folder.find(
            (e) => isMemoryFile(e.name) && importedId(e.name) === item.id,
          );
          if (imported) throw new ReadOnlyItemError(imported.name);
          const twin = folder.find((e) => e.name !== key && e.name.toLowerCase() === key);
          if (twin) {
            throw new UnsafeKeyError(
              twin.name,
              `differs from ${key} only in case; on a case-insensitive file system they are one file`,
            );
          }
          const same = folder.find((e) => e.name === key);
          const previous = same ? await loadEntry(same) : undefined;
          if (previous && !previous.engram) throw new ReadOnlyItemError(key);
          const ref: StoreRef = { adapter: name, key };
          await atomicWrite(join(root, key), root, key, serialise({ ...item, store_ref: ref }));
          return ref;
        }),
      );
    },
    async read(ref) {
      return (await load(keyOf(ref)))?.item;
    },
    async delete(ref) {
      const key = keyOf(ref);
      return serial(() =>
        locked(async () => {
          const loaded = await load(key);
          if (!loaded) return;
          if (!loaded.engram) throw new ReadOnlyItemError(key);
          await rm(join(root, key), { force: true, maxRetries: 10, retryDelay: 10 });
        }),
      );
    },
    // Card CDEL (ADR 0059): under the folder lock, as every write and delete,
    // and then by an atomic rename of the file aside, so the bytes judged
    // are the bytes removed: a writer that replaces or recreates the file
    // after the rename keeps its file, whether or not it takes the lock.
    // What remains: a writer that opened the file before the rename and
    // writes into it in place after its bytes were read (microseconds).
    async deleteIf(ref, expected) {
      const key = keyOf(ref);
      return serial(() =>
        locked(async () => {
          const loaded = await load(key);
          if (!loaded) return "absent";
          if (!loaded.engram) throw new ReadOnlyItemError(key);
          if (recordDigest(loaded.item) !== expected) return "changed";
          await options.beforeMoveAside?.();
          const path = join(root, key);
          const tomb = await moveAside(path, root, key);
          if (tomb === undefined) return "absent";
          await options.afterMoveAside?.();
          let same = false;
          try {
            const moved = await readTombstone(tomb);
            const again = moved ? parseFile(key, moved.bytes, moved.stats.mtime) : undefined;
            same = again?.engram === true && recordDigest(again.item) === expected;
          } catch {
            same = false;
          }
          if (!same) {
            await restoreTombstone(tomb, path);
            return "changed";
          }
          // Judged: marked gone first, so a stop before the removal is never
          // put back (review finding CDEL-5). A removal that fails leaves the
          // gone file to the next locked call's recovery: the record is gone
          // from the store either way, so it is no failure of this delete
          // (verification finding V-4).
          const gone = await markGone(tomb);
          await options.afterMarkGone?.(gone);
          await rm(gone, { force: true, maxRetries: 10, retryDelay: 10 }).catch(() => undefined);
          // A writer recreated the file after the rename: the judged bytes are
          // gone, but the ref holds another record, which stands and which the
          // next adoption judges (review finding CDEL-2).
          return (await present(path)) ? "changed" : "deleted";
        }),
      );
    },
    ...((options.check ?? "list") === "list" ? {} : { survey }),
    matches: contentMatches,
    async list(scope) {
      return (await all()).filter((i) => i.scope === scope);
    },
    async search(query, scopeFilter) {
      if (scopeFilter.length === 0) return [];
      return (await all()).filter(
        (i) => scopeFilter.includes(i.scope) && matchesFilesQuery(i, query),
      );
    },
  };
  return adapter;
}

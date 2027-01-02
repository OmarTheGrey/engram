// Finding and reading sources (card TW21): the paths a person names, each a
// file or a folder, walked with bounds as `engram discover` walks (card
// E9.10), every candidate file matched to a reader by its shape and read as
// it is found, one at a time (card TW21's review, finding 7): a session file
// is streamed a line at a time and only the person's own turns keep their
// text, so a folder of several gigabytes is never held in memory. A folder
// walk takes `.jsonl`, `.json` and `.zip` files; it follows no link, enters
// no dot folder, and skips Claude Code's set-aside copies of a transcript
// (`.orphaned-` and `.superseded-` in the name, as the vendor's directory
// page names them), each counted with its reason. A ZIP is opened in memory
// and its conversations files read, one ZIP level inside it too (Claude's
// export packs ZIPs in a ZIP); a ZIP deeper than that is skipped and said.
// A source no reader recognises, or one a reader refuses, is reported with
// the reason and read no further: nothing is guessed.
//
// Each source keeps its path, size, modified time and sha256, which scan and
// stage print and the cache keeps, and each record's locator starts with the
// file's own name (card TW21's review, finding 8). A session file outside
// its harness's own folders (Claude Code's projects folder, Codex's sessions
// folders, pi's sessions folder) is marked `outside`, which a stage refuses
// without `--allow-outside`: a file an agent wrote into a project is not a
// harness's record of the person's typing.
//
// Card TW22 adds mail (mbox, EML), calendars (ICS) and chat exports (Slack,
// Telegram, WhatsApp): a walk also takes `.mbox`, `.eml` and `.ics` files,
// and a ZIP's Slack day files, Telegram `result.json` and mail and calendar
// members. A mail reader parses asynchronously (postal-mime), so reading is
// async; each source is still read as it is found, one at a time. A
// WhatsApp export is a `.txt` file, which a walk does not take (a folder of
// notes would be refused file by file): name it.
import { createHash } from "node:crypto";
import {
  closeSync,
  type Dirent,
  lstatSync,
  openSync,
  readdirSync,
  readSync,
  realpathSync,
} from "node:fs";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { withoutEnd } from "@engram/core";
import {
  MULTI_PARTY,
  type Reader,
  type ReaderName,
  type ReadResult,
  type SourceInput,
  shortHash,
  UnknownFormatError,
} from "./reader.ts";
import { chatgptExport } from "./readers/chatgpt-export.ts";
import { claudeCode } from "./readers/claude-code.ts";
import { claudeExport } from "./readers/claude-export.ts";
import { codex } from "./readers/codex.ts";
import { eml } from "./readers/eml.ts";
import { ics } from "./readers/ics.ts";
import { line } from "./readers/line.ts";
import { mbox } from "./readers/mbox.ts";
import { pi } from "./readers/pi.ts";
import { signal } from "./readers/signal.ts";
import { slack } from "./readers/slack.ts";
import { telegram } from "./readers/telegram.ts";
import { whatsapp } from "./readers/whatsapp.ts";
import { isZip, readZip, ZipError } from "./zip.ts";

/** Every reader, in the order recognition tries them. */
export const READERS: readonly Reader[] = [
  pi,
  codex,
  claudeCode,
  chatgptExport,
  claudeExport,
  ics,
  mbox,
  eml,
  slack,
  telegram,
  whatsapp,
  line,
  signal,
];

/** How deep a folder walk goes and how many entries it lists, per path named. */
export const WALK_BOUNDS = { depth: 8, entries: 100_000 } as const;
/** The largest source file read. */
export const MAX_SOURCE_BYTES = 1024 * 1024 * 1024;
/** The largest ZIP read: its members are held in memory. */
export const MAX_ZIP_BYTES = 512 * 1024 * 1024;

/** A file a walk takes: a transcript, an export's JSON, a mailbox, a message, a calendar, or a ZIP. */
const candidate = (name: string) => /\.(jsonl|json|zip|mbox|eml|ics)$/i.test(name);
/** A Claude Code transcript set aside by the harness itself. */
const setAside = (name: string) => /\.orphaned-|\.superseded-/.test(name);
/** A ZIP member worth reading: an export's conversations file, or a ZIP of them. */
const exportMember = (name: string) =>
  /(^|\/)conversations(-\d+)?\.json$/i.test(name) ||
  /(^|\/)conversations(-\d+)?\.zip$/i.test(name) ||
  // Card TW22: a Slack export's day files and lists, Telegram's result.json,
  // and mailboxes, messages and calendars (a mail provider's takeout).
  /(^|\/)\d{4}-\d{2}-\d{2}\.json$/.test(name) ||
  /(^|\/)(users|channels|groups|mpims|dms)\.json$/i.test(name) ||
  /(^|\/)result\.json$/i.test(name) ||
  // Card TW22's review fix pass: a Signal export's frames.
  /(^|\/)main\.jsonl$/i.test(name) ||
  /\.(mbox|eml|ics)$/i.test(name);

/** The readers whose sources a harness keeps in folders of its own. */
export const SESSION_READERS: readonly ReaderName[] = ["claude-code", "codex", "pi"];

/** Where the harnesses keep their sessions: the home and the variables that move them. */
export interface HarnessPlaces {
  home: string;
  env: Readonly<Record<string, string | undefined>>;
}

/**
 * Each session reader's own folders: Claude Code's `projects` under
 * $CLAUDE_CONFIG_DIR (each of a comma-separated list), `~/.claude` and
 * `$XDG_CONFIG_HOME/claude` (`~/.config/claude`), as ccusage looks for
 * them; Codex's `sessions` and `archived_sessions` under $CODEX_HOME, else
 * `~/.codex`; pi's `~/.pi/agent/sessions`.
 */
export function harnessFolders(p: HarnessPlaces): Record<"claude-code" | "codex" | "pi", string[]> {
  const claudeHomes = [
    ...(p.env.CLAUDE_CONFIG_DIR ?? "")
      .split(",")
      .map((d) => d.trim())
      .filter((d) => d !== ""),
    join(p.home, ".claude"),
    join(p.env.XDG_CONFIG_HOME || join(p.home, ".config"), "claude"),
  ];
  const codexHome = p.env.CODEX_HOME || join(p.home, ".codex");
  return {
    "claude-code": claudeHomes.map((d) => join(d, "projects")),
    codex: [join(codexHome, "sessions"), join(codexHome, "archived_sessions")],
    pi: [join(p.home, ".pi", "agent", "sessions")],
  };
}

const fold = (p: string) =>
  process.platform === "win32" || process.platform === "darwin" ? p.toLowerCase() : p;
const real = (p: string) => {
  try {
    return realpathSync.native(p);
  } catch {
    return resolve(p);
  }
};
/** Whether `inner` lies in `outer`, both by real path, without case where the file system ignores it. */
const within = (outer: string, inner: string) => {
  const rel = relative(fold(real(outer)), fold(real(inner)));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel) && !rel.startsWith(sep));
};

export interface Refusal {
  path: string;
  reason: string;
}

export interface Read {
  results: (ReadResult & { path: string })[];
  refused: Refusal[];
  /** What a walk passed over and why: set-aside transcripts, dot folders, links, ZIPs too deep. */
  skipped: Refusal[];
  /** Paths a walk stopped at a bound under; the counts are then a floor. */
  bounded: string[];
}

/** The reader a source's shape matches, or undefined when none does. */
export function readerFor(input: SourceInput, only?: ReaderName): Reader | undefined {
  const readers = only === undefined ? READERS : READERS.filter((r) => r.name === only);
  return readers.find((r) => r.recognises(input));
}

const sha256OfBytes = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** A file's sha256, streamed. */
function sha256OfFile(file: string): string {
  const hash = createHash("sha256");
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(1 << 20);
    for (;;) {
      const got = readSync(fd, buf, 0, buf.length, null);
      if (got === 0) break;
      hash.update(buf.subarray(0, got));
    }
  } finally {
    closeSync(fd);
  }
  return hash.digest("hex");
}

/** The first four bytes of a file. */
function magic(file: string): Uint8Array {
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(4);
    const got = readSync(fd, buf, 0, 4, 0);
    return buf.subarray(0, got);
  } finally {
    closeSync(fd);
  }
}

/**
 * A record of a source as a stage keeps it: only a person's turn keeps its
 * text; its locator names the file. A source that names more than one party
 * (MULTI_PARTY) is named by its file name's short hash instead (card TW22's
 * review fix pass), since its name may name a third party ("WhatsApp Chat
 * with +20 100 999 8888.txt") and the locator is kept in a row's
 * `provenance.ref`, which a grant would show.
 */
function kept(result: ReadResult, input: SourceInput): ReadResult & { path: string } {
  const base = (input.path.split(/[\\/!]/).at(-1) ?? input.path).replace(/[\r\n]/g, "_");
  const name = MULTI_PARTY.has(result.reader) ? shortHash(base) : base;
  return {
    ...result,
    path: input.path,
    source: { path: input.path, size: input.size, mtime: input.mtime, sha256: input.sha256 },
    records: result.records.map((r) => ({
      ...r,
      text: r.author.role === "person" ? r.text : "",
      locator: `file:${name}/${r.locator}`,
    })),
  };
}

/**
 * Every source under `paths` read by the reader its shape matches (`format`
 * narrows them to one), each as it is found; a source none recognises, or
 * one its reader refuses, is refused with the reason, and nothing of it is
 * read. The same bytes named twice (a file and a folder holding it) are read
 * once. With `harness`, a session source outside its harness's folders is
 * marked `outside`.
 */
export async function readSources(
  paths: readonly string[],
  cwd: string,
  options: {
    format?: ReaderName;
    bounds?: { depth: number; entries: number };
    harness?: HarnessPlaces;
  } = {},
): Promise<Read> {
  const bounds = options.bounds ?? WALK_BOUNDS;
  const results: Read["results"] = [];
  const refused: Refusal[] = [];
  const skipped: Refusal[] = [];
  const bounded: string[] = [];
  const seen = new Set<string>();
  const folders = options.harness === undefined ? undefined : harnessFolders(options.harness);

  const readOne = async (input: SourceInput, onDisk: string | undefined) => {
    if (seen.has(input.sha256)) return;
    seen.add(input.sha256);
    const reader = readerFor(input, options.format);
    if (reader === undefined) {
      refused.push({
        path: input.path,
        reason:
          options.format === undefined
            ? `no reader recognises the file's shape (readers: ${READERS.map((r) => r.name).join(", ")}); nothing read from it`
            : `not in the ${options.format} format; nothing read from it`,
      });
      return;
    }
    try {
      const result = kept(await reader.read(input), input);
      if (folders !== undefined && onDisk !== undefined && SESSION_READERS.includes(reader.name))
        result.outside = !folders[reader.name as "claude-code" | "codex" | "pi"].some((f) =>
          within(f, onDisk),
        );
      results.push(result);
    } catch (e) {
      if (!(e instanceof UnknownFormatError)) throw e;
      refused.push({ path: input.path, reason: e.message });
    }
  };

  const readFile = async (file: string, shown: string) => {
    let stat: ReturnType<typeof lstatSync>;
    try {
      stat = lstatSync(file);
    } catch (e) {
      refused.push({
        path: shown,
        reason: `unreadable (${(e as NodeJS.ErrnoException).code ?? "error"})`,
      });
      return;
    }
    if (stat.size > MAX_SOURCE_BYTES) {
      refused.push({
        path: shown,
        reason: `${stat.size} bytes, over the ${MAX_SOURCE_BYTES} a source may be`,
      });
      return;
    }
    const mtime = Number.isNaN(stat.mtime.getTime()) ? null : stat.mtime.toISOString();
    let head: Uint8Array;
    try {
      head = magic(file);
    } catch (e) {
      refused.push({
        path: shown,
        reason: `unreadable (${(e as NodeJS.ErrnoException).code ?? "error"})`,
      });
      return;
    }
    if (!isZip(head)) {
      await readOne(
        { path: shown, file, size: stat.size, mtime, sha256: sha256OfFile(file) },
        file,
      );
      return;
    }
    if (stat.size > MAX_ZIP_BYTES) {
      refused.push({
        path: shown,
        reason: `a ZIP of ${stat.size} bytes, over the ${MAX_ZIP_BYTES} read into memory; unpack it and name its conversations files`,
      });
      return;
    }
    try {
      const bytes = readWhole(file);
      for (const m of readZip(bytes, exportMember)) {
        if (!/\.zip$/i.test(m.name)) {
          await readOne(
            {
              path: `${shown}!${m.name}`,
              bytes: m.bytes,
              size: m.bytes.length,
              mtime,
              sha256: sha256OfBytes(m.bytes),
            },
            file,
          );
          continue;
        }
        for (const inner of readZip(m.bytes, exportMember)) {
          const at = `${shown}!${m.name}!${inner.name}`;
          if (/\.zip$/i.test(inner.name))
            skipped.push({
              path: at,
              reason:
                "a ZIP three levels deep, which is not opened; unpack it and name its conversations files",
            });
          else
            await readOne(
              {
                path: at,
                bytes: inner.bytes,
                size: inner.bytes.length,
                mtime,
                sha256: sha256OfBytes(inner.bytes),
              },
              file,
            );
        }
      }
    } catch (e) {
      if (!(e instanceof ZipError)) throw e;
      refused.push({ path: shown, reason: `a ZIP this reader cannot open: ${e.message}` });
    }
  };

  for (const given of paths) {
    const root = resolve(cwd, given);
    let stat: ReturnType<typeof lstatSync>;
    try {
      stat = lstatSync(root);
    } catch {
      refused.push({ path: given, reason: "no such file or folder" });
      continue;
    }
    if (stat.isFile()) {
      await readFile(root, given);
      continue;
    }
    if (!stat.isDirectory()) {
      refused.push({ path: given, reason: "not a file or a folder (a link is not followed)" });
      continue;
    }
    let listed = 0;
    const walk = async (dir: string, shown: string, depth: number): Promise<void> => {
      let entries: Dirent[];
      try {
        entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
          a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
        );
      } catch {
        refused.push({ path: shown, reason: "a folder that cannot be listed" });
        return;
      }
      for (const e of entries) {
        if (++listed > bounds.entries) {
          if (!bounded.includes(given)) bounded.push(given);
          return;
        }
        const full = join(dir, e.name);
        const show = `${shown}/${e.name}`;
        if (e.isSymbolicLink()) {
          skipped.push({ path: show, reason: "a link, which a walk does not follow" });
          continue;
        }
        if (e.isDirectory()) {
          if (e.name.startsWith(".")) {
            skipped.push({ path: show, reason: "a dot folder, which a walk does not enter" });
            continue;
          }
          if (depth >= bounds.depth) {
            if (!bounded.includes(given)) bounded.push(given);
            continue;
          }
          await walk(full, show, depth + 1);
        } else if (e.isFile() && candidate(e.name)) {
          if (setAside(e.name))
            skipped.push({
              path: show,
              reason: "a transcript Claude Code set aside (orphaned or superseded)",
            });
          else await readFile(full, show);
        }
      }
    };
    await walk(root, withoutEnd(given, "\\/") || basename(root), 0);
  }
  return { results, refused, skipped, bounded };
}

/** A ZIP file's bytes: read whole, as its central directory is at its end. */
function readWhole(file: string): Uint8Array {
  const size = lstatSync(file).size;
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(size);
    let at = 0;
    while (at < size) {
      const got = readSync(fd, buf, at, size - at, at);
      if (got === 0) break;
      at += got;
    }
    return buf.subarray(0, at);
  } finally {
    closeSync(fd);
  }
}

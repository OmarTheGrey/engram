// Finding and reading sources (card TW21): the paths a person names, each a
// file or a folder, walked with bounds as `engram discover` walks (card
// E9.10), every candidate file matched to a reader by its shape and read. A
// folder walk takes `.jsonl`, `.json` and `.zip` files; it follows no link,
// enters no dot folder, and skips Claude Code's set-aside copies of a
// transcript (`.orphaned-` and `.superseded-` in the name, as the vendor's
// directory page names them). A ZIP is opened in memory and its
// conversations files read, one ZIP level inside it too (Claude's export
// packs ZIPs in a ZIP). A source no reader recognises, or one a reader
// refuses, is reported with the reason and read no further: nothing is
// guessed.
import { createHash } from "node:crypto";
import { type Dirent, lstatSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import {
  type Reader,
  type ReaderName,
  type ReadResult,
  type SourceInput,
  UnknownFormatError,
} from "./reader.ts";
import { chatgptExport } from "./readers/chatgpt-export.ts";
import { claudeCode } from "./readers/claude-code.ts";
import { claudeExport } from "./readers/claude-export.ts";
import { codex } from "./readers/codex.ts";
import { pi } from "./readers/pi.ts";
import { isZip, readZip, ZipError } from "./zip.ts";

/** Every reader, in the order recognition tries them. */
export const READERS: readonly Reader[] = [pi, codex, claudeCode, chatgptExport, claudeExport];

/** How deep a folder walk goes and how many entries it lists, per path named. */
export const WALK_BOUNDS = { depth: 8, entries: 100_000 } as const;
/** The largest source file read. */
export const MAX_SOURCE_BYTES = 1024 * 1024 * 1024;

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** A file a walk takes: a transcript, an export's JSON, or a ZIP. */
const candidate = (name: string) =>
  /\.(jsonl|json|zip)$/i.test(name) && !/\.orphaned-|\.superseded-/.test(name);
/** A ZIP member worth reading: an export's conversations file, or a ZIP of them. */
const exportMember = (name: string) =>
  /(^|\/)conversations(-\d+)?\.json$/i.test(name) || /(^|\/)conversations(-\d+)?\.zip$/i.test(name);

export interface Refusal {
  path: string;
  reason: string;
}

export interface Found {
  inputs: SourceInput[];
  refused: Refusal[];
  /** Paths a walk stopped at a bound under; the counts are then a floor. */
  bounded: string[];
}

/** The source files under `paths`, each read into memory once. */
export function findSources(
  paths: readonly string[],
  cwd: string,
  bounds: { depth: number; entries: number } = WALK_BOUNDS,
): Found {
  const inputs: SourceInput[] = [];
  const refused: Refusal[] = [];
  const bounded: string[] = [];
  const readFile = (path: string, shown: string) => {
    let bytes: Uint8Array;
    try {
      const size = lstatSync(path).size;
      if (size > MAX_SOURCE_BYTES) {
        refused.push({
          path: shown,
          reason: `${size} bytes, over the ${MAX_SOURCE_BYTES} a source may be`,
        });
        return;
      }
      bytes = readFileSync(path);
    } catch (e) {
      refused.push({
        path: shown,
        reason: `unreadable (${(e as NodeJS.ErrnoException).code ?? "error"})`,
      });
      return;
    }
    if (!isZip(bytes)) {
      inputs.push({ path: shown, bytes, sha256: sha256(bytes) });
      return;
    }
    try {
      for (const m of readZip(bytes, exportMember)) {
        if (/\.zip$/i.test(m.name)) {
          for (const inner of readZip(m.bytes, exportMember))
            if (!/\.zip$/i.test(inner.name))
              inputs.push({
                path: `${shown}!${m.name}!${inner.name}`,
                bytes: inner.bytes,
                sha256: sha256(inner.bytes),
              });
        } else inputs.push({ path: `${shown}!${m.name}`, bytes: m.bytes, sha256: sha256(m.bytes) });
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
      readFile(root, given);
      continue;
    }
    if (!stat.isDirectory()) {
      refused.push({ path: given, reason: "not a file or a folder (a link is not followed)" });
      continue;
    }
    let listed = 0;
    const walk = (dir: string, shown: string, depth: number) => {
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
        if (e.isDirectory()) {
          if (e.name.startsWith(".")) continue;
          if (depth >= bounds.depth) {
            if (!bounded.includes(given)) bounded.push(given);
            continue;
          }
          walk(full, show, depth + 1);
        } else if (e.isFile() && candidate(e.name)) readFile(full, show);
      }
    };
    walk(root, given.replace(/[\\/]+$/, "") || basename(root), 0);
  }
  return { inputs, refused, bounded };
}

/** The reader a source's shape matches, or undefined when none does. */
export function readerFor(input: SourceInput, only?: ReaderName): Reader | undefined {
  const readers = only === undefined ? READERS : READERS.filter((r) => r.name === only);
  return readers.find((r) => r.recognises(input));
}

export interface Read {
  results: (ReadResult & { path: string })[];
  refused: Refusal[];
  bounded: string[];
}

/**
 * Every source under `paths` read by the reader its shape matches (`format`
 * narrows them to one); a source none recognises, or one its reader refuses,
 * is refused with the reason, and nothing of it is read. The same bytes
 * named twice (a file and a folder holding it) are read once.
 */
export function readSources(
  paths: readonly string[],
  cwd: string,
  options: { format?: ReaderName; bounds?: { depth: number; entries: number } } = {},
): Read {
  const found = findSources(paths, cwd, options.bounds);
  const results: Read["results"] = [];
  const refused = [...found.refused];
  const seen = new Set<string>();
  for (const input of found.inputs) {
    if (seen.has(input.sha256)) continue;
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
      continue;
    }
    try {
      results.push({ ...reader.read(input), path: input.path });
    } catch (e) {
      if (!(e instanceof UnknownFormatError)) throw e;
      refused.push({ path: input.path, reason: e.message });
    }
  }
  return { results, refused, bounded: found.bounded };
}

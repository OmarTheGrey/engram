// make clean-temp (card TMPLEAK): removes the folders earlier session runs left
// in the OS temporary folder. Until card TMPLEAK, pi wrote its credentials and
// model catalogue (.pi-agent/auth.json, .pi-agent/models-store.json, both
// empty) into each session's temporary cwd after the run had removed it, and
// the pi-extension test harness never removed its cwd at all, so folders named
// engram-rn1-*, engram-b4-*, engram-d3-*, engram-b5-* and engram-s05-* piled up
// (card X23's finding, docs/log/2026-12-01-x23-finding-pi-agent-dir-leak.md;
// engram-b5-*, LongMemEval's probe, by the orchestrator's decision of
// 2026-12-01).
//
// A folder is removed only when its name starts with one of those five
// prefixes, nothing in it was modified within the last hour (a session running
// now may be using it), and it holds nothing but pi's stores: the .pi-agent
// folder, auth.json and models-store.json each empty or an empty JSON object,
// and pi's empty lock folders beside them. An engram-s05-* folder may also hold,
// at its top and by exact name, the files the harness's attack test wrote into
// it (control.txt and ran<N>.txt; packages/pi-extension/test/attacks.test.ts).
// Any other such folder is refused, listed and kept. Symbolic links and
// junctions are never followed: each entry is lstat'ed once, and a link refuses
// its folder.
//
// Card GV59t: and the folders the test suites left, some 300,000 on the lead's
// machine, before each test file had a temporary folder of its own: each kind by
// its exact name, holding only what clean-temp-kinds.ts says that kind may, by
// exact path. A link that kind may hold is removed itself, before its folder is;
// any other link refuses the folder. An embedded Postgres server's folder is kept
// while the process its postmaster.pid names is there.
//
// Each folder is judged on its own (review finding TMPLEAK-1): a folder that
// vanishes while it is judged (a session removing its own cwd) is counted as
// gone; any other file-system error keeps the folder and lists it with its
// error code; the report is printed whatever happens.
//
//   node scripts/clean-temp.ts [--root <folder>] [--dry-run]
//
// --root defaults to os.tmpdir(); --dry-run reports without removing.
// Exit codes: 0 nothing kept but recent folders; 1 a folder refused for what
// it holds; 3 a folder that could not be judged or removed (an error, which a
// rerun may clear), whether or not another was refused; 2 a usage error.
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KINDS, kindOf, mayHold } from "./clean-temp-kinds.ts";

/** The leftover folders' prefixes: card X23's finding's four, and LongMemEval's probe's. */
export const PREFIXES = [
  "engram-rn1-",
  "engram-b4-",
  "engram-d3-",
  "engram-b5-",
  "engram-s05-",
] as const;

/** The harness's folders, where attacks.test.ts wrote its marker files before card TMPLEAK. */
const HARNESS_PREFIX = "engram-s05-";

/** Those marker files, by exact name, at the folder's top: `echo ran > control.txt` and `ran<N>.txt`. */
export const HARNESS_TEST_FILE = /^(?:control|ran\d+)\.txt$/;

/** A folder modified more recently than this is kept: a session may be using it. */
export const MIN_AGE_MS = 60 * 60 * 1000;

/** pi's stores, the only files a leftover may hold, and the lock folders pi takes on them. */
const STORES = new Set([".pi-agent/auth.json", ".pi-agent/models-store.json"]);
const LOCKS = new Set([".pi-agent/auth.json.lock", ".pi-agent/models-store.json.lock"]);

/** The file-system calls the command makes; tests replace some to plant errors and races. */
export interface Io {
  lstat(path: string): fs.Stats;
  readdir(path: string): string[];
  readFile(path: string): string;
  rm(path: string): void;
  /** Removes a link itself. */
  unlink(path: string): void;
  exists(path: string): boolean;
  /** True while a process of this id is there. */
  alive(pid: number): boolean;
}

export const NODE_IO: Io = {
  lstat: (p) => fs.lstatSync(p),
  readdir: (p) => fs.readdirSync(p),
  readFile: (p) => fs.readFileSync(p, "utf8"),
  rm: (p) => fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 }),
  // rmSync on a link, not recursive, takes the link alone, a junction too.
  unlink: (p) => fs.rmSync(p, { force: true }),
  exists: (p) => fs.existsSync(p),
  alive(pid) {
    try {
      process.kill(pid, 0);
      return true;
    } catch (e) {
      return codeOf(e) === "EPERM";
    }
  },
};

export interface CleanReport {
  /** Removed (or, in a dry run, to be removed), by name, sorted. */
  removed: string[];
  /** Kept because something in them was modified within MIN_AGE_MS. */
  recent: string[];
  /** Gone before they were judged or removed: something else removed them. */
  gone: string[];
  /** Kept because they hold something other than pi's empty stores. */
  refused: { name: string; reason: string }[];
  /** Kept because a file-system call on them failed, with its error code. */
  failed: { name: string; code: string; during: "judge" | "remove" }[];
}

type Verdict =
  | { kind: "removable"; links: string[] }
  | { kind: "recent" }
  | { kind: "refused"; reason: string };

/** An empty store: an empty file, or a JSON object with no key. */
function emptyStore(io: Io, path: string): boolean {
  const text = io.readFile(path).trim();
  if (text === "") return true;
  try {
    const value: unknown = JSON.parse(text);
    return (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value) &&
      Object.keys(value).length === 0
    );
  } catch {
    return false;
  }
}

interface Entry {
  rel: string;
  path: string;
  stat: fs.Stats;
}

/**
 * Every entry under `dir`, relative and with forward slashes, each lstat'ed
 * once; a link (a symbolic link or a junction) is listed and not entered.
 */
function walk(io: Io, dir: string, rel = ""): Entry[] {
  const out: Entry[] = [];
  for (const name of io.readdir(dir).sort()) {
    const r = rel === "" ? name : `${rel}/${name}`;
    const path = join(dir, name);
    const stat = io.lstat(path);
    out.push({ rel: r, path, stat });
    if (stat.isDirectory() && !stat.isSymbolicLink()) out.push(...walk(io, path, r));
  }
  return out;
}

function judge(io: Io, name: string, dir: string, now: number, minAgeMs: number): Verdict {
  const top = io.lstat(dir);
  if (!top.isDirectory() || top.isSymbolicLink())
    return { kind: "refused", reason: "not a folder" };
  const entries = walk(io, dir);
  const newest = Math.max(top.mtimeMs, ...entries.map((e) => e.stat.mtimeMs));
  if (now - newest < minAgeMs) return { kind: "recent" };
  const suite = kindOf(name);
  if (suite !== undefined) return judgeSuite(io, suite, entries);
  for (const { rel, path, stat: s } of entries) {
    const ok =
      !s.isSymbolicLink() &&
      ((rel === ".pi-agent" && s.isDirectory()) ||
        (STORES.has(rel) && s.isFile()) ||
        (LOCKS.has(rel) && s.isDirectory()) ||
        (name.startsWith(HARNESS_PREFIX) && HARNESS_TEST_FILE.test(rel) && s.isFile()));
    if (!ok) return { kind: "refused", reason: `${rel} is not one of pi's stores` };
    if (STORES.has(rel) && !emptyStore(io, path))
      return { kind: "refused", reason: `${rel} is not an empty store` };
  }
  return { kind: "removable", links: [] };
}

/** A folder a test suite left: everything in it is what its kind may hold. */
function judgeSuite(io: Io, kind: string, entries: readonly Entry[]): Verdict {
  const links: string[] = [];
  for (const { rel, path, stat: s } of entries) {
    const what = s.isSymbolicLink()
      ? "link"
      : s.isDirectory()
        ? "folder"
        : s.isFile()
          ? "file"
          : undefined;
    if (what === undefined || !mayHold(kind, rel, what))
      return { kind: "refused", reason: `${rel} is not what engram-${kind}- folders hold` };
    if (STORES.has(rel) && !emptyStore(io, path))
      return { kind: "refused", reason: `${rel} is not an empty store` };
    if (what === "link") links.push(path);
    if (kind === "pg" && rel === "data/postmaster.pid") {
      const pid = Number.parseInt(io.readFile(path), 10);
      if (pid > 0 && io.alive(pid))
        return { kind: "refused", reason: `its server, process ${pid}, may still run` };
    }
  }
  if (kind === "pg" && entries.length > 0 && !entries.some((e) => e.rel === "data/PG_VERSION"))
    if (entries.some((e) => e.rel.startsWith("data/")))
      return { kind: "refused", reason: "data is not a Postgres cluster: no PG_VERSION" };
  return { kind: "removable", links };
}

const codeOf = (e: unknown): string =>
  typeof e === "object" && e !== null && typeof (e as { code?: unknown }).code === "string"
    ? (e as { code: string }).code
    : "UNKNOWN";

/** Judges every prefixed entry of `root`, removing the removable ones unless `dryRun`. */
export function cleanTemp(options: {
  root: string;
  now: number;
  minAgeMs?: number;
  dryRun?: boolean;
  io?: Partial<Io>;
}): CleanReport {
  const { root, now, minAgeMs = MIN_AGE_MS, dryRun = false } = options;
  const io: Io = { ...NODE_IO, ...options.io };
  const report: CleanReport = { removed: [], recent: [], gone: [], refused: [], failed: [] };
  const names = io
    .readdir(root)
    .filter((n) => PREFIXES.some((p) => n.startsWith(p)) || kindOf(n) !== undefined)
    .sort();
  for (const name of names) {
    const dir = join(root, name);
    let verdict: Verdict;
    try {
      verdict = judge(io, name, dir, now, minAgeMs);
    } catch (e) {
      // A folder that is no longer there was removed by someone else while it
      // was judged (a session removing its own cwd): nothing to do.
      if (codeOf(e) === "ENOENT" && !io.exists(dir)) report.gone.push(name);
      else report.failed.push({ name, code: codeOf(e), during: "judge" });
      continue;
    }
    if (verdict.kind === "recent") report.recent.push(name);
    else if (verdict.kind === "refused") report.refused.push({ name, reason: verdict.reason });
    else if (dryRun) report.removed.push(name);
    else {
      try {
        for (const link of verdict.links) io.unlink(link);
        io.rm(dir);
        report.removed.push(name);
      } catch (e) {
        report.failed.push({ name, code: codeOf(e), during: "remove" });
      }
    }
  }
  return report;
}

/** 3 when a folder could not be judged or removed, else 1 when one was refused, else 0. */
export function exitCode(report: CleanReport): number {
  if (report.failed.length > 0) return 3;
  return report.refused.length > 0 ? 1 : 0;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The printed report, one line per count and one per folder kept for a reason. */
export function formatReport(root: string, report: CleanReport, dryRun: boolean): string[] {
  const byKind = new Map<string, number>();
  for (const n of report.removed) {
    const kind = kindOf(n);
    if (kind !== undefined) byKind.set(kind, (byKind.get(kind) ?? 0) + 1);
  }
  const byPrefix = [
    ...PREFIXES.map((p) => `${p} ${report.removed.filter((n) => n.startsWith(p)).length}`),
    ...Object.keys(KINDS)
      .filter((k) => byKind.has(k))
      .map((k) => `engram-${k}- ${byKind.get(k)}`),
  ].join(", ");
  const verb = dryRun ? "would remove" : "removed";
  const lines = [
    `clean-temp: ${root}`,
    `${verb} ${plural(report.removed.length, "folder")} (${byPrefix})`,
    `kept ${plural(report.recent.length, "folder")} modified within the last ${MIN_AGE_MS / 60_000} minutes`,
    `skipped ${plural(report.gone.length, "folder")} removed by something else while it ran`,
    `refused ${plural(report.refused.length, "folder")} holding more than what their kind may${report.refused.length === 0 ? "" : ", kept:"}`,
    ...report.refused.map((r) => `  ${join(root, r.name)}: ${r.reason}`),
    `could not read or remove ${plural(report.failed.length, "folder")}${report.failed.length === 0 ? "" : ", kept:"}`,
    ...report.failed.map(
      (f) =>
        `  ${join(root, f.name)}: ${f.code} while ${f.during === "judge" ? "reading" : "removing"} it`,
    ),
  ];
  return lines;
}

function main(argv: string[]): number {
  let root = tmpdir();
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--root" && argv[i + 1] !== undefined) root = argv[++i] as string;
    else if (a === "--dry-run") dryRun = true;
    else {
      console.error(
        `usage: node scripts/clean-temp.ts [--root <folder>] [--dry-run] (unknown: ${a})`,
      );
      return 2;
    }
  }
  let isDir = false;
  try {
    isDir = fs.statSync(root).isDirectory();
  } catch {
    isDir = false;
  }
  if (!isDir) {
    console.error(`clean-temp: ${root} is not a folder`);
    return 2;
  }
  let report: CleanReport;
  try {
    report = cleanTemp({ root, now: Date.now(), dryRun });
  } catch (e) {
    // Only listing the root itself can fail here; every folder is judged apart.
    console.error(`clean-temp: ${root} could not be listed: ${codeOf(e)}`);
    return 3;
  }
  for (const line of formatReport(root, report, dryRun)) console.log(line);
  return exitCode(report);
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));

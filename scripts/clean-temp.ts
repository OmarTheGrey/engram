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
// Any other such folder is refused, listed and kept; the command then exits 1.
// Symbolic links are never followed.
//
//   node scripts/clean-temp.ts [--root <folder>] [--dry-run]
//
// --root defaults to os.tmpdir(); --dry-run reports without removing.
import { lstatSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

export interface CleanReport {
  /** Removed (or, in a dry run, to be removed), by name, sorted. */
  removed: string[];
  /** Kept because something in them was modified within MIN_AGE_MS. */
  recent: string[];
  /** Kept because they hold something other than pi's empty stores. */
  refused: { name: string; reason: string }[];
}

type Verdict = { kind: "removable" } | { kind: "recent" } | { kind: "refused"; reason: string };

/** An empty store: an empty file, or a JSON object with no key. */
function emptyStore(path: string): boolean {
  const text = readFileSync(path, "utf8").trim();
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

/** Every entry under `dir`, relative and with forward slashes, without following links. */
function walk(dir: string, rel = ""): { rel: string; path: string }[] {
  const out: { rel: string; path: string }[] = [];
  for (const name of readdirSync(dir).sort()) {
    const r = rel === "" ? name : `${rel}/${name}`;
    const path = join(dir, name);
    out.push({ rel: r, path });
    const s = lstatSync(path);
    if (s.isDirectory() && !s.isSymbolicLink()) out.push(...walk(path, r));
  }
  return out;
}

function judge(name: string, dir: string, now: number, minAgeMs: number): Verdict {
  const top = lstatSync(dir);
  if (!top.isDirectory() || top.isSymbolicLink())
    return { kind: "refused", reason: "not a folder" };
  const entries = walk(dir);
  const newest = Math.max(top.mtimeMs, ...entries.map((e) => lstatSync(e.path).mtimeMs));
  if (now - newest < minAgeMs) return { kind: "recent" };
  for (const { rel, path } of entries) {
    const s = lstatSync(path);
    const ok =
      !s.isSymbolicLink() &&
      ((rel === ".pi-agent" && s.isDirectory()) ||
        (STORES.has(rel) && s.isFile()) ||
        (LOCKS.has(rel) && s.isDirectory()) ||
        (name.startsWith(HARNESS_PREFIX) && HARNESS_TEST_FILE.test(rel) && s.isFile()));
    if (!ok) return { kind: "refused", reason: `${rel} is not one of pi's stores` };
    if (STORES.has(rel) && !emptyStore(path))
      return { kind: "refused", reason: `${rel} is not an empty store` };
  }
  return { kind: "removable" };
}

/** Judges every prefixed entry of `root`, removing the removable ones unless `dryRun`. */
export function cleanTemp(options: {
  root: string;
  now: number;
  minAgeMs?: number;
  dryRun?: boolean;
}): CleanReport {
  const { root, now, minAgeMs = MIN_AGE_MS, dryRun = false } = options;
  const report: CleanReport = { removed: [], recent: [], refused: [] };
  const names = readdirSync(root)
    .filter((n) => PREFIXES.some((p) => n.startsWith(p)))
    .sort();
  for (const name of names) {
    const dir = join(root, name);
    const verdict = judge(name, dir, now, minAgeMs);
    if (verdict.kind === "recent") report.recent.push(name);
    else if (verdict.kind === "refused") report.refused.push({ name, reason: verdict.reason });
    else {
      if (!dryRun) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
      report.removed.push(name);
    }
  }
  return report;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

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
    isDir = statSync(root).isDirectory();
  } catch {
    isDir = false;
  }
  if (!isDir) {
    console.error(`clean-temp: ${root} is not a folder`);
    return 2;
  }
  const report = cleanTemp({ root, now: Date.now(), dryRun });
  const byPrefix = PREFIXES.map(
    (p) => `${p} ${report.removed.filter((n) => n.startsWith(p)).length}`,
  ).join(", ");
  const verb = dryRun ? "would remove" : "removed";
  console.log(`clean-temp: ${root}`);
  console.log(`${verb} ${plural(report.removed.length, "folder")} (${byPrefix})`);
  console.log(
    `kept ${plural(report.recent.length, "folder")} modified within the last ${MIN_AGE_MS / 60_000} minutes`,
  );
  console.log(
    `refused ${plural(report.refused.length, "folder")} holding more than pi's empty stores${report.refused.length === 0 ? "" : ", kept:"}`,
  );
  for (const r of report.refused) console.log(`  ${join(root, r.name)}: ${r.reason}`);
  return report.refused.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));

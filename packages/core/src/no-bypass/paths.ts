// No-bypass on the filesystem (ADR 0014, decision D10): a file tool on a path
// inside an adapter root reads or writes the store without the Plane. Paths
// are resolved the way pi's tools resolve them (utils/paths.js in pi 1.3.0:
// unicode spaces made plain, a leading `@` dropped, on Windows a Git Bash,
// MSYS, Cygwin or WSL drive path such as `/c/...` mapped to `C:\...`, `~`
// expanded, a `file://` URL made a path, relative to the session's cwd), and
// also as written, so either reading is checked; then through realpath where
// the path or its nearest existing ancestor exists, so a symlink into the
// root is caught, and compared without case on Windows. A recursive tool
// (grep, find) is also blocked when a root lies inside the directory it
// searches; with no path it searches the cwd.
//
// Which arguments are paths (review round 2, defect 4): every string under a
// key that names a path (path, file, dir, src, target, ...), at any depth of
// the input, inside objects and arrays; and every string anywhere in the input
// that is path-like on its own: absolute (`/x`, `C:\x`, `\\host\x`), from the
// home directory (`~/x`), explicitly relative (`./x`, `../x`) or a `file://`
// URL, on a single line. Other free text (a file's new content, an edit's old
// text, a search pattern) is not read as a path: a relative path mentioned
// inside such text is not checked, and a hard link to a store file from
// outside the root is not seen either.
//
// What the disk is asked (card GV65's review): never for a path on another
// host, which may take 21 seconds not to answer, and is judged by its text
// (hosts.ts); a link that leads to one is read, not followed. Every other
// question is charged to the check's budget and kept for the whole call, a
// folder that does not exist answering for all it would hold.
import {
  type Dirent,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { spend } from "./cost.ts";
import { DEVICE_UNC, hostOf, isThisMachine, isWslHost } from "./hosts.ts";
import { otherNames } from "./names.ts";

export { LOOPBACK_HOST } from "./hosts.ts";

/** pi's tools that search a directory tree. */
const RECURSIVE = new Set(["grep", "find"]);
/** pi's tools whose path is optional (the cwd when absent). */
const OPTIONAL_PATH = new Set(["grep", "find", "ls"]);
/** Argument names that hold a path, in any tool, at any depth. */
const PATH_KEY =
  /^(path|paths|file|files|file_?path|file_?paths|filepath|filename|dir|dirs|directory|directories|folder|cwd|root|target|target_?file|src|source_?path|dest|destination|out_?file|out_?dir|output_?path|input_?path|notebook_?path)$/i;
/** A string that is a path on its own, whatever key holds it. */
const PATH_LIKE = /^(\/|~(\/|\\|$)|\.\.?(\/|\\)|[A-Za-z]:[\\/]|\\\\|file:\/\/)/;
/** Unicode spaces pi's tools read as plain spaces. */
const UNICODE_SPACES = /[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g;

/** The paths a tool call names, and whether the tool descends into directories. */
export function toolPaths(
  toolName: string,
  input: Record<string, unknown>,
): { paths: (string | undefined)[]; recursive: boolean } {
  const paths: string[] = [];
  const visit = (value: unknown, underPathKey: boolean, depth: number) => {
    if (depth > 32) return;
    spend(4);
    if (typeof value === "string") {
      spend(4 * value.length);
      if (underPathKey || (PATH_LIKE.test(value.trim()) && !/[\r\n]/.test(value)))
        paths.push(value);
      return;
    }
    if (Array.isArray(value)) {
      for (const v of value) visit(v, underPathKey, depth + 1);
      return;
    }
    if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) visit(v, PATH_KEY.test(k), depth + 1);
    }
  };
  visit(input, false, 0);
  const out: (string | undefined)[] = [...new Set(paths)];
  if (out.length === 0 && OPTIONAL_PATH.has(toolName)) out.push(undefined);
  return { paths: out, recursive: RECURSIVE.has(toolName) };
}

/**
 * A Git Bash, MSYS, Cygwin or WSL drive path (`/c/x`, `/cygdrive/c/x`,
 * `/mnt/c/x`) as the Windows path it names, else undefined (review round 2,
 * defect 2). The same mapping pi's tools apply on Windows.
 */
export function shellDrivePath(path: string): string | undefined {
  if (!path.startsWith("/") || path.startsWith("//")) return undefined;
  const m = /^\/(?:mnt\/|cygdrive\/)?([a-zA-Z])(?:\/(.*))?$/.exec(path.replaceAll("\\", "/"));
  if (!m) return undefined;
  return `${(m[1] as string).toUpperCase()}:\\${(m[2] ?? "").replaceAll("/", "\\")}`;
}

/**
 * A Windows path through this machine's own admin share or a device prefix
 * as the drive path it names, else undefined (review finding R3-7; card RV3,
 * RV-ADP-7; card GV65's review): `\\<host>\C$\x` and `\\<host>\ADMIN$\x`
 * (the Windows folder) for each of the machine's own names and addresses
 * (hosts.ts), `\\?\C:\x`, `\\.\C:\x`, the device namespace's
 * `\\?\UNC\<host>\C$\x` and `\\.\UNC\<host>\C$\x`, and a drive through the
 * Linux subsystem's share, `\\wsl$\<name>\mnt\c\x`. Another host's share is
 * another machine, and is not mapped. A share with a name of its own
 * (`\\localhost\work\x`) is not either: which folder it stands for is not in
 * the path (ADR 0014's stated limit).
 */
export function uncDrivePath(path: string): string | undefined {
  const m = /^[\\/]{2}([^\\/]+)[\\/]([^\\/]+)(?:[\\/](.*))?$/s.exec(
    path.replace(DEVICE_UNC, "\\\\"),
  );
  if (!m) return undefined;
  const [, host, share, rest = ""] = m as unknown as [string, string, string, string?];
  const drive = (letter: string, inside: string) =>
    `${letter.toUpperCase()}:\\${inside.replace(/\//g, "\\")}`;
  if (isWslHost(host)) {
    const mounted = /^mnt[\\/]([a-zA-Z])(?:[\\/](.*))?$/s.exec(rest);
    return mounted === null ? undefined : drive(mounted[1] as string, mounted[2] ?? "");
  }
  const device = host === "?" || host === ".";
  if (!device && !isThisMachine(host)) return undefined;
  if (/^[a-zA-Z][$:]$/.test(share)) return drive(share[0] as string, rest);
  if (!device && /^admin\$$/i.test(share))
    return join(process.env.SystemRoot ?? "C:\\Windows", rest.replace(/\//g, "\\"));
  return undefined;
}

/**
 * What one question to the disk is charged (card GV65's review), in steps of
 * 25 to 50 nanoseconds: looking at one name took 40 microseconds at the
 * median and 140 at the 99th percentile on the development machine under
 * other work, a real path or a folder's list some 700.
 */
export const LOOK = 2_000;
export const READ = 20_000;

/** What the disk has said while a check runs, so nothing is asked twice (HOOK2-8, N5). */
interface Answers {
  /** canonical's answers, by the path as given. */
  paths: Map<string, string>;
  /** Whether a path is there, or, for a link that leads to another host, the path there. */
  there: Map<string, boolean | string>;
  /** The real path of each head. */
  reals: Map<string, string>;
  /** Hosts a store or the session's folder lies on: they are asked. */
  near: Set<string>;
}
let answers: Answers | undefined;
/** How often the disk was asked in the last whole check, for the tests. */
let asked = 0;
let lastAsked = 0;
export const lastDiskCalls = () => lastAsked;

/**
 * Runs `fn` with the disk's answers kept for its duration: one check
 * resolves the same few roots and words many times. Nested calls share the
 * outer cache. `near` are the paths the check is about, its roots and its
 * folder: the host one of them lies on is a host in use, and is asked.
 */
export function withCanonicalCache<T>(fn: () => T, near: readonly string[] = []): T {
  const outer = answers;
  const mine = outer ?? { paths: new Map(), there: new Map(), reals: new Map(), near: new Set() };
  for (const path of near) {
    const host = hostOf(path);
    if (host !== undefined && !mine.near.has(host)) {
      mine.near.add(host);
      // What was said of this host's paths by their text alone no longer holds.
      mine.paths.clear();
      mine.there.clear();
    }
  }
  if (outer !== undefined) return fn();
  answers = mine;
  asked = 0;
  try {
    return fn();
  } finally {
    answers = undefined;
    lastAsked = asked;
  }
}

/** A check that may ask the disk only of what surely answers would have to ask of more. */
export class Unasked extends Error {
  constructor() {
    super("the disk would have to be asked of a path that may not answer");
    this.name = "Unasked";
  }
}
let sure: ((path: string) => boolean) | undefined;

/**
 * Runs `check` asking the disk only of paths `may` admits (card GV59c,
 * no-bypass/local.ts); any other question throws Unasked, and none is
 * answered by a guess.
 */
export function askingOnly<T>(may: (path: string) => boolean, check: () => T): T {
  const outer = sure;
  sure = may;
  try {
    return check();
  } finally {
    sure = outer;
  }
}

/** One question to the disk of `path`, charged before it is asked. */
function ask<T>(cost: number, path: string, question: () => T): T | undefined {
  if (sure?.(path) === false) throw new Unasked();
  spend(cost);
  asked++;
  try {
    return question();
  } catch {
    return undefined;
  }
}

/** Whether the disk is not to be asked for `path` (absolute): it names a host the check is not about. */
function elsewhere(path: string): boolean {
  const host = hostOf(path);
  return host !== undefined && answers?.near.has(host) !== true;
}

/** `path` as the absolute, real path a tool would reach (lower case on Windows). */
export function canonical(path: string): string {
  const known = answers?.paths.get(path);
  if (known !== undefined) return known;
  const answer = canonicalNow(path);
  answers?.paths.set(path, answer);
  return answer;
}

/** The most links followed from one path, as a system's own limit is. */
const MAX_LINKS = 40;

/** Whether one name is there, its folder being there: true, false, or where on another host it leads. */
function thereAt(path: string, links: number): boolean | string {
  const known = answers?.there.get(path);
  if (known !== undefined) return known;
  const seen = ask(LOOK, path, () => lstatSync(path, { throwIfNoEntry: false }));
  let answer: boolean | string = seen !== undefined;
  if (seen?.isSymbolicLink()) {
    const target = ask(LOOK, path, () => readlinkSync(path));
    // Where it leads is not known without following it.
    if (target === undefined && sure !== undefined) throw new Unasked();
    // A link that cannot be read (a mounted volume's) is there, and realpath says where it leads.
    if (target !== undefined) {
      const to = resolve(dirname(path), target);
      const led = links >= MAX_LINKS ? undefined : placeOf(to, links + 1);
      answer = led === undefined ? false : (led.far ?? led.rest === "");
    }
  }
  answers?.there.set(path, answer);
  return answer;
}

/**
 * How much of an absolute path is there, read from its root down: the
 * longest part that is, and the rest. Nothing below a missing name is asked
 * for. `far` is the path on another host it lies at or leads to, unasked.
 */
function placeOf(path: string, links = 0): { head: string; rest: string; far?: string } {
  if (elsewhere(path)) return { head: path, rest: "", far: path };
  const { root } = parse(path);
  let head = root;
  let from = root.length;
  if (thereAt(root, links) !== true) return { head, rest: path.slice(from) };
  while (from < path.length) {
    let to = path.indexOf(sep, from);
    if (to < 0) to = path.length;
    const next = path.slice(0, to);
    const there = thereAt(next, links);
    if (typeof there === "string") {
      const far = join(there, path.slice(to));
      return { head: far, rest: "", far };
    }
    if (!there) break;
    head = next;
    from = to + 1;
  }
  return { head, rest: path.slice(from) };
}

function canonicalNow(path: string): string {
  const given = resolve(path);
  // This machine's own shares are read as the drives they are, so no path through one asks the network.
  const full = (process.platform === "win32" ? uncDrivePath(given) : undefined) ?? given;
  spend(8 * full.length);
  const { head, rest, far } = placeOf(full);
  let real = far ?? answers?.reals.get(head);
  if (real === undefined) {
    // Unreadable: the normalised path is kept.
    real = ask(READ, head, () => realpathSync.native(head)) ?? head;
    answers?.reals.set(head, real);
  }
  const whole = rest === "" ? real : join(real, rest);
  return process.platform === "win32" ? whole.toLowerCase() : whole;
}

/** The entries of a folder, at most `most`; undefined when it is not there, cannot be read or lies on another host. */
export function listFolder(folder: string, most: number): Dirent[] | undefined {
  const { rest, far } = placeOf(folder);
  if (far !== undefined || rest !== "") return undefined;
  return ask(READ + 20 * most, folder, () => readdirSync(folder, { withFileTypes: true }))?.slice(
    0,
    most,
  );
}

/** The name in the package.json of a folder (absolute, on this machine); undefined when there is none to read. */
export function packageName(folder: string): string | undefined {
  const file = join(folder, "package.json");
  const { rest, far } = placeOf(file);
  if (far !== undefined || rest !== "") return undefined;
  const text = ask(READ, file, () => {
    const seen = lstatSync(file);
    return seen.isFile() && seen.size < 65_536 ? readFileSync(file, "utf8") : "";
  });
  return /"name"\s{0,9}:\s{0,9}"([^"\n]{1,214})"/.exec(text ?? "")?.[1];
}

/** Whether `child` is `parent` or inside it. */
export function within(child: string, parent: string): boolean {
  const rel = relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/**
 * `path` with a leading `~`, `~/` or `~user` read as the folder it names, or
 * undefined when it has none. `~user` is taken as the folder named `user`
 * beside `home` (`/home/u` for `~u` when home is `/home/me`), the usual
 * layout; a user whose home folder lies elsewhere is not found (card RV7,
 * core review finding RV-CORE-5; ADR 0014's amendment). `~+` and `~-` are
 * read in a shell command alone (operators.ts).
 */
export function expandHome(path: string, home: string = homedir()): string | undefined {
  if (path === "~" || path.startsWith("~/") || path.startsWith("~\\"))
    return join(home, path.slice(1));
  const m = /^~([A-Za-z0-9._][A-Za-z0-9._-]*)(?:[\\/](.*))?$/.exec(path);
  if (!m) return undefined;
  return join(dirname(home), m[1] as string, m[2] ?? "");
}

/**
 * Every absolute path a tool's path argument may reach: as pi's tools resolve
 * it, as written, and by the plain path it is another name of (names.ts,
 * card GV70). `roots` are what is guarded.
 */
export function resolveToolPath(
  path: string,
  cwd: string,
  home: string = homedir(),
  roots: readonly string[] = [],
): string[] {
  const out = new Set<string>();
  for (const spaces of [path, path.replace(UNICODE_SPACES, " ")]) {
    let p = spaces.startsWith("@") ? spaces.slice(1) : spaces;
    if (/^file:\/\//i.test(p)) {
      try {
        p = fileURLToPath(p);
      } catch {
        // not a file URL pi could read either
      }
    }
    for (const name of [p, ...otherNames(p, { cwd, home, roots })]) {
      if (name !== p) spend(400);
      p = name;
      if (p === "~" || p.startsWith("~/") || p.startsWith("~\\")) p = join(home, p.slice(1));
      out.add(resolve(cwd, p));
      // A shell reads `~user` as that user's home (RV-CORE-5); pi's tools do not.
      const named = p.startsWith("~") ? expandHome(p, home) : undefined;
      if (named !== undefined) out.add(resolve(named));
      const drive = process.platform === "win32" ? shellDrivePath(p) : undefined;
      if (drive !== undefined) out.add(resolve(drive));
      const unc = process.platform === "win32" ? uncDrivePath(p) : undefined;
      if (unc !== undefined) out.add(resolve(unc));
    }
  }
  return [...out];
}

export interface RootCheck {
  cwd: string;
  roots: readonly string[];
  /** The tool descends into directories: also blocked when a root is inside the path. */
  recursive: boolean;
  /** The folder `~` names; the process's home when absent (the hook passes the CLI's). */
  home?: string;
}

/**
 * The root `path` is an ancestor of, if any (review finding R3-13): a folder
 * holding a protected file, such as `~/.engram` for the log or `.claude` for
 * the settings, which `rm -rf` or `mv` would remove with the file. Only a
 * folder strictly inside one of `below` counts, so the project folder and the
 * home folder themselves, and anything above them, are not hits. Card HOOK2:
 * a folder that is itself one of `below` is no hit even when it lies inside
 * another (the project inside the home folder), as R3-13 states; before, the
 * Claude Code and Codex hooks, which pass both, refused `git add .` and
 * `find . -name '*.ts'` in a project under the home folder.
 */
export function ancestorOfRoot(
  path: string | undefined,
  check: RootCheck & { below: readonly string[] },
): string | undefined {
  const targets = resolveToolPath(path ?? ".", check.cwd, check.home, check.roots).map(canonical);
  const stops = check.below.map(canonical);
  return check.roots.find((root) => {
    const r = canonical(root);
    return targets.some((t) => t !== r && within(r, t) && strictlyBelow(t, stops));
  });
}

/** Whether `folder` (canonical) lies strictly inside one of `stops` and is none of them. */
export const strictlyBelow = (folder: string, stops: readonly string[]): boolean =>
  stops.every((s) => folder !== s) && stops.some((s) => within(folder, s));

/**
 * The root a whole-tree operation on `path` would read or copy, if any (card
 * HOOK2): `path` holds the root, and lies inside none of `exempt` (the
 * project: a walk over it is the developer's daily `grep -r TODO .`, and
 * reaches only the protected files inside it, which R3-13's ancestor rule
 * guards from removal).
 */
export function walkedRootOf(
  path: string | undefined,
  check: RootCheck & { exempt: readonly string[] },
): string | undefined {
  const targets = resolveToolPath(path ?? ".", check.cwd, check.home, check.roots).map(canonical);
  const exempt = check.exempt.map(canonical);
  return check.roots.find((root) => {
    const r = canonical(root);
    return targets.some((t) => t !== r && within(r, t) && !exempt.some((e) => within(t, e)));
  });
}

/** The store root `path` reaches, if any; an absent path is the cwd. */
export function storeRootOf(path: string | undefined, check: RootCheck): string | undefined {
  const targets = resolveToolPath(path ?? ".", check.cwd, check.home, check.roots).map(canonical);
  return check.roots.find((root) => {
    const r = canonical(root);
    return targets.some((t) => within(t, r) || (check.recursive && within(r, t)));
  });
}

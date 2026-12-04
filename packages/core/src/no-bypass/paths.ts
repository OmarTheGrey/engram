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
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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
    if (typeof value === "string") {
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
 * The names of this machine's loopback address in a UNC path: `localhost`,
 * any 127.0.0.0/8 address (in full or short dotted form, `127.1`), IPv6's
 * `[::1]` (any spelling of its zeros) and its UNC literal
 * `0--1.ipv6-literal.net` (card RV3, RV-ADP-7). The machine's network name
 * or another address of it is not here (ADR 0014's stated limit).
 */
export const LOOPBACK_HOST =
  "(?:localhost|127(?:\\.\\d{1,3}){1,3}|\\[(?:0{0,4}:){1,7}:?0{0,3}1\\]|(?:0{0,4}-){1,7}-?0{0,3}1\\.ipv6-literal\\.net)";

/** `\\?\UNC\` and `\\.\UNC\`: the device namespace's spelling of `\\`. */
const DEVICE_UNC = /^[\\/]{2}[?.][\\/]unc[\\/]/i;

/** A drive through a loopback share or a device prefix, after DEVICE_UNC is read as `\\`. */
const UNC_DRIVE = new RegExp(
  `^[\\\\/]{2}(?:${LOOPBACK_HOST}|\\?|\\.)[\\\\/]([a-zA-Z])[$:](?:[\\\\/](.*))?$`,
  "i",
);

/**
 * A Windows path through the machine's own admin share or a device prefix
 * (`\\localhost\C$\x`, `\\127.0.0.1\C$\x`, `\\[::1]\C$\x`,
 * `\\0--1.ipv6-literal.net\C$\x`, `\\?\C:\x`, `\\.\C:\x`, and the device
 * namespace's `\\?\UNC\localhost\C$\x` and `\\.\UNC\localhost\C$\x`) as the
 * drive path it names, else undefined (review finding R3-7; card RV3,
 * RV-ADP-7). Another host's share is another machine, and is not mapped.
 */
export function uncDrivePath(path: string): string | undefined {
  const m = UNC_DRIVE.exec(path.replace(DEVICE_UNC, "\\\\"));
  if (!m) return undefined;
  return `${(m[1] as string).toUpperCase()}:\\${(m[2] ?? "").replace(/\//g, "\\")}`;
}

/** canonical's answers while a shell check runs (card HOOK2, review finding HOOK2-8). */
let memo: Map<string, string> | undefined;
/** Whether a folder exists, and a head's real path, while a shell check runs (HOOK2's last pass, N5). */
let present: Map<string, boolean> | undefined;
let reals: Map<string, string> | undefined;

/**
 * Runs `fn` with canonical's answers kept for its duration: one shell check
 * resolves the same few roots and words many times, and each answer costs
 * file system calls. Nested calls share the outer cache.
 */
export function withCanonicalCache<T>(fn: () => T): T {
  if (memo !== undefined) return fn();
  memo = new Map();
  present = new Map();
  reals = new Map();
  try {
    return fn();
  } finally {
    memo = undefined;
    present = undefined;
    reals = undefined;
  }
}

/** `path` as the absolute, real path a tool would reach (lower case on Windows). */
export function canonical(path: string): string {
  const known = memo?.get(path);
  if (known !== undefined) return known;
  const answer = canonicalNow(path);
  memo?.set(path, answer);
  return answer;
}

/**
 * Whether `path` exists, asked of the file system only when its folder
 * does, and kept while a shell check runs: thousands of words under folders
 * that do not exist cost one call per folder, not one per word.
 */
function exists(path: string): boolean {
  const known = present?.get(path);
  if (known !== undefined) return known;
  const parent = dirname(path);
  const answer = (parent === path || exists(parent)) && existsSync(path);
  present?.set(path, answer);
  return answer;
}

function canonicalNow(path: string): string {
  let head = resolve(path);
  const tail: string[] = [];
  while (!exists(head)) {
    const parent = dirname(head);
    if (parent === head) break;
    tail.unshift(basename(head));
    head = parent;
  }
  let real = reals?.get(head);
  if (real === undefined) {
    real = head;
    try {
      real = realpathSync.native(head);
    } catch {
      // unreadable: keep the normalised path
    }
    reals?.set(head, real);
  }
  const full = join(real, ...tail);
  return process.platform === "win32" ? full.toLowerCase() : full;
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
 * core review finding RV-CORE-5; ADR 0014's amendment). `~+` and `~-` are not read.
 */
export function expandHome(path: string, home: string = homedir()): string | undefined {
  if (path === "~" || path.startsWith("~/") || path.startsWith("~\\"))
    return join(home, path.slice(1));
  const m = /^~([A-Za-z0-9._][A-Za-z0-9._-]*)(?:[\\/](.*))?$/.exec(path);
  if (!m) return undefined;
  return join(dirname(home), m[1] as string, m[2] ?? "");
}

/** Every absolute path a tool's path argument may reach: as pi's tools resolve it, and as written. */
export function resolveToolPath(path: string, cwd: string, home: string = homedir()): string[] {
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
  const targets = resolveToolPath(path ?? ".", check.cwd, check.home).map(canonical);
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
  const targets = resolveToolPath(path ?? ".", check.cwd, check.home).map(canonical);
  const exempt = check.exempt.map(canonical);
  return check.roots.find((root) => {
    const r = canonical(root);
    return targets.some((t) => t !== r && within(r, t) && !exempt.some((e) => within(t, e)));
  });
}

/** The store root `path` reaches, if any; an absent path is the cwd. */
export function storeRootOf(path: string | undefined, check: RootCheck): string | undefined {
  const targets = resolveToolPath(path ?? ".", check.cwd, check.home).map(canonical);
  return check.roots.find((root) => {
    const r = canonical(root);
    return targets.some((t) => within(t, r) || (check.recursive && within(r, t)));
  });
}

// Card GV59t: the one way a test makes a temporary folder, and what keeps a run
// from leaving any behind. Test runs had left about 311,000 folders in the
// machine's temporary folder.
//
// A run has one folder, <tmp>/engram-tests/<pid>-<six characters>, made and
// removed by each-run.global.ts (a globalSetup of every project). Inside it each test
// file has a folder of its own, which each-file.setup.ts (a setup file of every
// project) names in TMPDIR, TEMP and TMP before the file is loaded. Node's
// tmpdir() reads those on every call and a child process inherits them, so
// whatever a test, the product or a process it starts puts in "the temporary
// folder" lands there, and no file ever sees another's.
//
// When the file ends, passed or failed, what the file asked to be closed is
// closed, the folders tempFolder() made are removed, and anything else found in
// the file's folder fails the file by name: it was made some other way and
// left. The file's folder is removed all the same.
import { mkdtempSync, readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

/** The variables Node's tmpdir() and the programs a test starts read. */
export const TMP_VARS = ["TMPDIR", "TEMP", "TMP"] as const;

/** Names a run's folder to its workers; set by each-run.global.ts. */
export const RUN_FOLDER_VAR = "ENGRAM_TEST_RUN_FOLDER";

/**
 * Left by a tool and not by a test, and removed like the rest: Node's compile
 * cache, pi's module loader, the folder of a vitest run a test starts, and what
 * Playwright removes only some time after its browser is gone.
 */
const NOT_A_TESTS =
  /^(?:node-compile-cache|jiti|engram-tests|playwright(?:-artifacts|_chromiumdev_profile)-\w+)$/;

interface FileTemp {
  /** The file's own temporary folder. */
  root: string;
  /** What tempFolder() made for it. */
  made: string[];
  /** What to close before anything is removed, the last first. */
  closers: (() => unknown)[];
  /** The variables as they were. */
  saved: Record<string, string | undefined>;
}

// On globalThis, so that the setup file and the test file agree on it however
// often this module is evaluated in one worker.
const KEY = Symbol.for("engram.test.temp");
const state = globalThis as { [KEY]?: FileTemp | undefined };

/**
 * A new, empty temporary folder whose name begins with `prefix`, removed when
 * the test file ends, pass or fail. A handle a test leaves open in it (a
 * database, a server) is given to closeAtEnd, since Windows refuses to remove a
 * file that is open.
 */
export function tempFolder(prefix = "engram-test-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  state[KEY]?.made.push(dir);
  return dir;
}

/** Sets an environment variable, or takes it away when `value` is undefined. */
export function setVariable(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

/** Closes `handle` when the test file ends, before its folders are removed; one already closed is left. */
export function closeAtEnd<T extends { close(): unknown }>(handle: T): T {
  state[KEY]?.closers.push(() => handle.close());
  return handle;
}

/** Gives the test file about to load a temporary folder of its own. */
export function openFileTemp(): void {
  const saved = Object.fromEntries(TMP_VARS.map((k) => [k, process.env[k]]));
  const root = mkdtempSync(join(process.env[RUN_FOLDER_VAR] ?? tmpdir(), "f-"));
  for (const k of TMP_VARS) process.env[k] = root;
  state[KEY] = { root, made: [], closers: [], saved };
}

/**
 * Closes and removes what the file made and puts the variables back. Returns
 * what was left in the file's folder by anything but tempFolder(), by name.
 */
export async function closeFileTemp(): Promise<string[]> {
  const file = state[KEY];
  if (file === undefined) return [];
  state[KEY] = undefined;
  for (const close of file.closers.reverse()) {
    try {
      await close();
    } catch {
      // closed already, by the test that opened it
    }
  }
  for (const k of TMP_VARS) setVariable(k, file.saved[k]);
  const ours = new Set(file.made.filter((d) => dirname(d) === file.root).map((d) => basename(d)));
  const found = readdirSync(file.root);
  const tools = found.filter((n) => NOT_A_TESTS.test(n));
  // A browser that does not end when it is told to holds its profile: what a tool
  // still holds is left to the run's end (each-run.global.ts), and only that.
  for (const name of found.filter((n) => !tools.includes(n)))
    await removeFolder(join(file.root, name));
  for (const dir of file.made.filter((d) => dirname(d) !== file.root)) await removeFolder(dir);
  await removeFolder(file.root, tools.length > 0 ? 2_000 : undefined).catch((e) => {
    if (tools.length === 0) throw e;
  });
  return found.filter((n) => !ours.has(n) && !tools.includes(n));
}

/**
 * Removes a folder and what is in it, following no link. Windows refuses while
 * a process that has just ended still holds a file, so a refusal is tried again
 * for `within` milliseconds; one that lasts is an error that names the file.
 * (rm's own retries are of each file and of each folder above it, so they
 * multiply: thirteen of them took two minutes over one open database.)
 *
 * A database of a library that offers no close (Mem0's) is closed when its
 * handle is collected, and a worker that goes on to other files may not collect
 * for a long while: the first refusal asks for a collection.
 */
export async function removeFolder(dir: string, within = 10_000): Promise<void> {
  const until = performance.now() + within;
  for (let refused = false; ; refused = true) {
    try {
      return await rm(dir, { recursive: true, force: true });
    } catch (e) {
      if (performance.now() > until) throw e;
      if (!refused) collect();
      await new Promise((later) => setTimeout(later, 100));
    }
  }
}

/** Collects what nothing refers to any more; the flag only makes `gc` a name a new context has. */
function collect(): void {
  setFlagsFromString("--expose-gc");
  (runInNewContext("gc") as () => void)();
}

/** The words a file that left something behind fails with. */
export function leftBehind(names: string[]): string {
  const shown = names.slice(0, 10).join(", ") + (names.length > 10 ? ", ..." : "");
  return `this test file left ${names.length} in the temporary folder: ${shown}; make a folder with tempFolder() (scripts/test/temp.ts), or remove it`;
}

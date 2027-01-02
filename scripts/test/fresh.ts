// What keeps one test file from another when a worker runs more than one
// (card GV59t). With `isolate: false` (vitest.shared.ts) a worker keeps the
// modules it has loaded, so the product's source and the packages it uses are
// evaluated once a worker and not once a file, which was half the processor
// time of a run. A file still starts as in a worker of its own where it counts:
//
// - every test helper it loads (any module under a test/ or bench/ folder) is
//   evaluated afresh, so what one holds (a folder, a counter, a list of open
//   handles) is this file's alone;
// - a file that replaces a module (vi.mock, vi.doMock) gets every module
//   afresh, and so does the file after it, since a module evaluated before the
//   replacement would keep the real one, and one evaluated under it the fake;
// - the environment and the working folder are put back when the file ends.
//
// What a file changes elsewhere (a builtin's prototype, a module of the source
// that keeps state) is the file's to put back, as it always was for its tests.
import { readFileSync } from "node:fs";
import { join } from "node:path";

interface ModuleNode {
  file?: string;
}
interface Modules {
  idToModuleMap: Map<string, ModuleNode>;
  invalidateModule(node: ModuleNode): void;
}
/** Vitest's own state of this worker, the part read here. */
interface WorkerState {
  filepath?: string;
  evaluatedModules?: Modules;
}

/** Or a file that asks for it in so many words: one that looks at what the source does as it is loaded. */
const REPLACES_A_MODULE = /\bvi\.(?:mock|doMock|unmock|doUnmock)\(|^\/\/ @fresh-source/m;
const VITESTS_OWN = /\/(?:vitest|@vitest\/[^/]+)\/dist\/|vitest-virtual-/;
/** By its path from the repository's root. scripts/test/, which holds what runs here, is not one. */
const TEST_HELPER = /^(?:packages\/[^/]+\/|fixtures\/.+\/)?(?:test|bench)\//;
const ROOT = `${join(import.meta.dirname, "..", "..").replaceAll("\\", "/")}/`;

const KEY = Symbol.for("engram.test.modules-replaced");
const LET_GO = Symbol.for("engram.test.before-fresh-source");
const holder = globalThis as {
  [KEY]?: boolean;
  [LET_GO]?: Map<string, () => void>;
  __vitest_worker__?: WorkerState;
};

/**
 * Has `letGo` run before the source is evaluated afresh in this worker: for what
 * a helper keeps from file to file that was made by the source's own modules,
 * and would be a stranger to the next ones. One a name, the last given.
 */
export function beforeFreshSource(name: string, letGo: () => void): void {
  holder[LET_GO] ??= new Map();
  holder[LET_GO].set(name, letGo);
}

/** The test file this worker runs now, with forward slashes. */
export function currentTestFile(): string {
  return (holder.__vitest_worker__?.filepath ?? "").replaceAll("\\", "/");
}

/** Drops what must be evaluated again for the file about to load; before the file, and its helpers, are. */
export function freshModules(): void {
  const worker = holder.__vitest_worker__;
  const modules = worker?.evaluatedModules;
  if (worker?.filepath === undefined || modules === undefined)
    throw new Error(
      "vitest keeps its worker's modules elsewhere now: scripts/test/fresh.ts reads them",
    );
  const replaces = REPLACES_A_MODULE.test(readFileSync(worker.filepath, "utf8"));
  const all = replaces || holder[KEY] === true;
  holder[KEY] = replaces;
  if (all) for (const letGo of holder[LET_GO]?.values() ?? []) letGo();
  for (const [id, node] of modules.idToModuleMap) {
    const path = (node.file ?? id).replaceAll("\\", "/");
    if (VITESTS_OWN.test(path)) continue;
    const inRepo = path.toLowerCase().startsWith(ROOT.toLowerCase());
    if (all || (inRepo && TEST_HELPER.test(path.slice(ROOT.length))))
      modules.invalidateModule(node);
  }
}

/**
 * Remembers the environment and the working folder; the function returned puts
 * them back. The environment is the process's own object: a plain one put in its
 * place takes every later change, and none reaches the process, whose temporary
 * folder is then one that has gone (SQLite's "unable to open database file").
 */
export function keepProcess(): () => void {
  const real = process.env;
  const env = { ...process.env };
  const cwd = process.cwd();
  return () => {
    process.env = real;
    for (const k of Object.keys(process.env)) if (!(k in env)) delete process.env[k];
    for (const [k, v] of Object.entries(env)) if (process.env[k] !== v) process.env[k] = v;
    if (process.cwd() !== cwd) process.chdir(cwd);
  };
}

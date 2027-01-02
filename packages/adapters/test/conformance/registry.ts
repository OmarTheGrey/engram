// Every adapter the conformance suite runs on, in one place (card A4). A new
// adapter is one entry here; conformance.test.ts runs the whole suite on every
// entry. There is no per-adapter skip list: the contract is the same for every
// store (AGENTS.md, "What not to do"). `lexical` opts an adapter whose search
// is exact term matching into full recall on the corpus; a semantic store may
// rank or miss items, so it runs the main suite only.
import { cpSync, rmSync } from "node:fs";
import { join } from "node:path";
import { currentTestFile } from "../../../../scripts/test/fresh.ts";
import { tempFolder } from "../../../../scripts/test/temp.ts";
import type { Adapter } from "../../src/contract.ts";
import { createHashingEmbedder } from "../../src/fake/embedder.ts";
import { createFakeAdapter } from "../../src/fake/index.ts";
import { createFilesAdapter } from "../../src/files/index.ts";
import { createLettaAdapter } from "../../src/letta/index.ts";
import { createMcpMemoryAdapter } from "../../src/mcp-memory/index.ts";
import { createMem0Adapter } from "../../src/mem0/index.ts";
import type { StampSeams } from "../../src/stamps.ts";
import type { Factory, Held } from "./suite.ts";
import { createValidityAdapter } from "./validity.ts";

export interface RegisteredAdapter {
  name: string;
  /** A fresh, empty store for each test. */
  factory: Factory;
  lexical: boolean;
  /**
   * One-time work before the suite runs on this adapter, such as loading a
   * large module, so that no case's budget pays it. conformance.test.ts runs
   * it once, after it installs the network guard and redirects MEM0_DIR.
   */
  setup?: () => Promise<void>;
}

/** Runs every registered adapter's `setup`, one after another. */
export async function setupAdapters(): Promise<void> {
  for (const { setup } of ADAPTERS) await setup?.();
}

const tempDirs: string[] = [];
/** A fresh temporary folder, removed by `cleanupAdapters`. */
function freshDir(prefix: string): string {
  const dir = tempFolder(prefix);
  tempDirs.push(dir);
  return dir;
}

/** Removes every temporary folder the registered factories created. */
export function cleanupAdapters(): void {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

let lettaTemplate: Promise<string> | undefined;
/**
 * A fresh MemFS repository: a copy of one template the Letta adapter
 * initialised (its init and setup commit) once per process, so each case
 * pays a folder copy and the adapter's open (two git calls), not an init.
 */
export async function freshLettaRepo(): Promise<string> {
  lettaTemplate ??= (async () => {
    const dir = freshDir("engram-letta-template-");
    await createLettaAdapter({ root: dir });
    return dir;
  })();
  const template = await lettaTemplate;
  const dir = freshDir("engram-letta-conformance-");
  cpSync(template, dir, { recursive: true });
  return dir;
}

/**
 * A factory over MemFS repositories, `open` opening the adapter on one. The
 * corpus is seventeen writes, each about three git processes, and a dozen
 * cases begin with it: it is written once each way a case asks for and its
 * repository copied (suite.ts, Factory.holding).
 */
export function overLetta(open: (root: string) => Promise<Adapter>): Factory {
  const held = new Map<unknown, Promise<Held>>();
  const fresh = async () => open(await freshLettaRepo());
  const hold = async (write: (adapter: Adapter) => Promise<Held["written"]>): Promise<Held> => {
    const root = await freshLettaRepo();
    const adapter = await open(root);
    const written = await write(adapter);
    const copy = async () => {
      const dir = freshDir("engram-letta-conformance-");
      cpSync(root, dir, { recursive: true });
      return open(dir);
    };
    return { adapter, written, copy };
  };
  return Object.assign(fresh, {
    holding: (write: (adapter: Adapter) => Promise<Held["written"]>) => {
      const known = held.get(write) ?? hold(write);
      held.set(write, known);
      return known;
    },
  });
}

/** Stamps by what the system says of a file whatever the store's size, on a clock an hour on, so what a case just wrote has settled. */
export const SETTLED: StampSeams = { contentFiles: -1, now: () => Date.now() + 3_600_000 };

export const ADAPTERS: RegisteredAdapter[] = [
  { name: "fake", factory: () => createFakeAdapter(), lexical: true },
  {
    // Card GV59d3: every store that can say what changed in it, as the
    // product's opener asks it to, under the same contract.
    name: "fake that says what changed",
    factory: () => createFakeAdapter({ survey: { stamps: new Map(), reads: [] } }),
    lexical: true,
  },
  {
    name: "fake without search, history or a conditional delete",
    factory: () => createFakeAdapter({ search: false, history: false, deleteIf: false }),
    lexical: false,
  },
  {
    // The fake with a validity index of its own, claiming native validity
    // (validity.ts, card A5), so the capability-honesty cases run on a store
    // that claims the capability; the plane never reads the flag, so every
    // plane test on the registry runs on it unchanged.
    name: "fake with native validity",
    factory: () => createValidityAdapter(),
    lexical: true,
  },
  {
    // Open-source Mem0 in-process: its own SQLite vector store in memory,
    // `infer: false`, the hashing fake as its embedding model, a model slot
    // that refuses every call, and telemetry off, so nothing needs the
    // network. conformance.test.ts also refuses fetch, sockets and DNS for
    // the whole run (network-guard.ts); ENGRAM_OFFLINE, set in CI, governs
    // the runner's model cache, not adapters.
    name: "mem0",
    factory: () => createMem0Adapter({ embedder: createHashingEmbedder(), dbPath: ":memory:" }),
    lexical: false,
    // The first Mem0 instance in a process loads `mem0ai/oss`, about 3 s in a
    // full run and up to 6 s on a loaded machine; later instances take
    // milliseconds (docs/log/2026-10-25-a1-mem0-conformance-warm-load.md). One
    // throwaway instance pays it here.
    setup: async () => {
      await createMem0Adapter({ embedder: createHashingEmbedder(), dbPath: ":memory:" });
    },
  },
  {
    // A folder of Markdown in the Claude Code memory layout (card A3); its
    // search is exact term matching, so it opts into full recall.
    name: "files",
    factory: () =>
      createFilesAdapter({ root: freshDir("engram-files-conformance-"), owner: "omar" }),
    lexical: true,
  },
  {
    name: "files that say what changed, by their bytes",
    factory: () =>
      createFilesAdapter({
        root: freshDir("engram-files-conformance-"),
        owner: "omar",
        check: "stamps",
      }),
    lexical: true,
  },
  {
    name: "files that say what changed, by the system's times",
    factory: () =>
      createFilesAdapter({
        root: freshDir("engram-files-conformance-"),
        owner: "omar",
        check: "stamps",
        stampSeams: SETTLED,
      }),
    lexical: true,
  },
  {
    name: "files of which no stamp is believed",
    factory: () =>
      createFilesAdapter({
        root: freshDir("engram-files-conformance-"),
        owner: "omar",
        check: "read",
      }),
    lexical: true,
  },
  {
    // A MemFS repository on local disk (card A2, ADR 0028), one commit per
    // write; its search is exact term matching over engram/, so it opts
    // into full recall.
    name: "letta",
    factory: overLetta((root) => createLettaAdapter({ root })),
    lexical: true,
  },
  {
    name: "letta that says what changed",
    factory: overLetta((root) => createLettaAdapter({ root, check: "stamps" })),
    lexical: true,
  },
  {
    // The MCP reference memory server's knowledge-graph file (card A6 of the
    // second absorb plan): each item one entity line in a JSONL file that
    // does not exist yet; its search is exact term matching, so it opts into
    // full recall.
    name: "mcp-memory",
    factory: () =>
      createMcpMemoryAdapter({
        file: join(freshDir("engram-mcp-memory-conformance-"), "memory.jsonl"),
        owner: "omar",
      }),
    lexical: true,
  },
  {
    name: "mcp-memory that says what changed",
    factory: () =>
      createMcpMemoryAdapter({
        file: join(freshDir("engram-mcp-memory-conformance-"), "memory.jsonl"),
        owner: "omar",
        check: "stamps",
      }),
    lexical: true,
  },
];

/**
 * A suite over every store takes most of its time on Letta's, whose every write
 * starts git, so it is shared out over two workers (card GV59t): a file named
 * `<name>.letta.test.ts`, which only imports `<name>.test.ts`, runs it on the
 * Letta stores, and `<name>.test.ts` runs it on the others, with what it tests
 * beside them.
 */
export const ON_LETTA = currentTestFile().endsWith(".letta.test.ts");
export const ADAPTERS_HERE = ADAPTERS.filter((a) => a.name.startsWith("letta") === ON_LETTA);

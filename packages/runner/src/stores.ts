// The stores a runner config may name (card B3), each built fresh and empty
// per session, offline. Mem0 runs in process exactly as the adapters'
// conformance registry builds it (packages/adapters/test/conformance/registry.ts):
// its own SQLite vector store in memory, `infer: false`, the hashing fake as
// its embedding model, a model slot that refuses every call, telemetry off.
// Letta (card A2, ADR 0028) is a MemFS repository the adapter initialises in
// a fresh temporary folder; git runs locally, never a network command. The
// files store (card A3) is a Markdown folder and the MCP memory store (card
// A6) the reference memory server's JSONL file, each in a fresh temporary
// folder too (card X23, ADR 0035's request-identity check; no registered
// config names either). The caller closes every store it opened
// (`closeStore`), which removes its folder; a process exit hook would not run
// in a test worker.
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type Adapter,
  createFakeAdapter,
  createFilesAdapter,
  createHashingEmbedder,
  createLettaAdapter,
  createMcpMemoryAdapter,
  createMem0Adapter,
} from "@engram/adapters";

/** Store names a config may use; nothing else in the runner names a store. */
export const STORES = ["fake", "mem0", "letta", "files", "mcp-memory"] as const;
export type StoreName = (typeof STORES)[number];

/** The temporary folder of each open store that keeps one (Letta, files, MCP memory). */
const storeRoots = new WeakMap<Adapter, string>();

/** The prefix of the temporary folder of every Letta store the runner opens. */
export const LETTA_STORE_PREFIX = "engram-runner-letta-";
/** The prefix of the temporary folder of every files store the runner opens. */
export const FILES_STORE_PREFIX = "engram-runner-files-";
/** The prefix of the temporary folder of every MCP memory store the runner opens. */
export const MCP_MEMORY_STORE_PREFIX = "engram-runner-mcp-memory-";

/**
 * The person id a files or MCP memory store is opened for. It names the
 * owner and scope of records the adapter imports, files or lines nothing
 * wrote through it; the runner's stores start empty, so it imports none.
 */
const RUNNER_OWNER = "runner";

const removeRoot = (root: string) =>
  rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });

/** A fresh, empty store of the named kind, reaching no network. */
export async function openStore(name: StoreName): Promise<Adapter> {
  switch (name) {
    case "fake":
      return createFakeAdapter();
    case "mem0":
      return createMem0Adapter({ embedder: createHashingEmbedder(), dbPath: ":memory:" });
    case "letta": {
      const root = mkdtempSync(join(tmpdir(), LETTA_STORE_PREFIX));
      try {
        const adapter = await createLettaAdapter({ root });
        storeRoots.set(adapter, root);
        return adapter;
      } catch (e) {
        await removeRoot(root);
        throw e;
      }
    }
    case "files": {
      const root = mkdtempSync(join(tmpdir(), FILES_STORE_PREFIX));
      const adapter = createFilesAdapter({ root: join(root, "memory"), owner: RUNNER_OWNER });
      storeRoots.set(adapter, root);
      return adapter;
    }
    case "mcp-memory": {
      const root = mkdtempSync(join(tmpdir(), MCP_MEMORY_STORE_PREFIX));
      const adapter = createMcpMemoryAdapter({
        file: join(root, "memory.jsonl"),
        owner: RUNNER_OWNER,
      });
      storeRoots.set(adapter, root);
      return adapter;
    }
  }
}

/** Releases what `openStore` made for this store: its temporary folder, if it has one. */
export async function closeStore(adapter: Adapter): Promise<void> {
  const root = storeRoots.get(adapter);
  if (root === undefined) return;
  storeRoots.delete(adapter);
  await removeRoot(root);
}

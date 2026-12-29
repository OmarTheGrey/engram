// One adapter per store, each implementing the Adapter contract.
// First, before anything can load `mem0ai/oss`: Mem0's telemetry off (R4-7).
import "./mem0/telemetry-off.ts";

export * from "./contract.ts";
export type { Embedder } from "./embedder.ts";
export { createHashingEmbedder } from "./fake/embedder.ts";
export { createFakeAdapter, type FakeAdapterOptions, type FakeSurvey } from "./fake/index.ts";
export {
  createFilesAdapter,
  type FileDiagnostic,
  type FilesAdapter,
  type FilesAdapterOptions,
  folderIdentity,
  importedItemId,
  matchesFilesQuery,
  ReadOnlyItemError,
  UnreadableItemError,
  UnsafeKeyError,
} from "./files/index.ts";
export { sealFilesAdapter } from "./files/sealed.ts";
export { checkMemfsRoot, deferLettaAdapter } from "./letta/deferred.ts";
export {
  createLettaAdapter,
  GitMissingError,
  gitVersion,
  LETTA_LOCK_STALE_MS,
  type LettaAdapter,
  type LettaAdapterOptions,
  matchesLettaQuery,
  NotMemfsRepositoryError,
  RepositoryBusyError,
  UnsafeLettaPathError,
} from "./letta/index.ts";
export { sealLettaAdapter } from "./letta/sealed.ts";
export {
  createMcpMemoryAdapter,
  ENGRAM_ENTITY_TYPE,
  importedRecordId,
  MCP_MEMORY_LOCK_STALE_MS,
  type McpMemoryAdapter,
  type McpMemoryAdapterOptions,
  memoryFileIdentity,
  observationKey,
  ReadOnlyRecordError,
  relationKey,
  UnknownMcpKeyError,
  UnsafeMemoryFileError,
} from "./mcp-memory/index.ts";
export { createMem0Adapter, type Mem0Adapter, type Mem0AdapterOptions } from "./mem0/index.ts";
export { type SealedMem0Options, sealMem0Adapter } from "./mem0/sealed.ts";
export { type SealedSearch, sealAdapter } from "./sealing.ts";
export { CONTENT_FILES, SETTLE_MS, type StampSeams, type StoreCheck } from "./stamps.ts";

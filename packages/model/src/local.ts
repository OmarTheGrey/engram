// A local model as one more pi-ai provider, `local` (card TW48, ADR 0065
// decisions 1, 6 and 8): a GGUF file run in process by node-llama-cpp, so a
// live run, the twin's responder and the demonstration's live scenes run with
// no key and no network once the file is on disk. Core still calls no model,
// and packages/cli reaches none: the provider is built here and registered by
// the runner's builtinLiveModels(); a ModelCall over it is injected at the
// boundary like any other (AGENTS.md rule 4, ADR 0033).
//
// - The models: research/configs/local-models.json, each a repository, a
//   revision, a file, its size, sha256 and licence, and the load and decoding
//   settings. The file is fetched once (`make local-model`) from the Hub at the
//   pinned revision into .engram/models/<name>/ (or ENGRAM_LOCAL_MODELS),
//   resumable, checked by size and sha256, refused under ENGRAM_OFFLINE=1, and
//   checked again before it is loaded. Never in the repository, never in a test.
// - The build in every cache key (AGENTS.md rule 7; the card's risk): a fixed
//   seed reproduces on one build and backend, not across them, so the model id
//   is `local/<name>/<backend>-<fingerprint>`, the fingerprint a hash of the
//   file's sha256, the backend, node-llama-cpp's version, this provider's
//   version and the load and decoding settings. `MODEL=local/<name>` resolves to
//   the build ENGRAM_LOCAL_BACKEND names (cpu by default; cuda, vulkan), so a
//   cassette recorded on CUDA never answers a CPU run and the two record into
//   separate folders.
// - Seeded (AGENTS.md rule 6): a call takes its seed from the request, or from
//   pi-ai's `samplingParams.seed` as the runner's answer path sends it; an
//   unseeded call is refused. A request with no temperature takes the model
//   card's recommended sampling. Each call starts from an empty context
//   sequence, so its reply depends on its request alone, never on the calls
//   before it.
// - What a call can ask: a JSON schema (a request's `responseSchema`, or the
//   OpenAI `response_format` the judge sends), enforced as a grammar; tool
//   calls in the hermes format under a grammar that admits only a well-formed
//   call or a plain answer (local-tools.ts, review fix pass); LoRA adapters,
//   each with a scale and named in the model id by its sha256 (card TW57).
// - The engine is an interface: `llamaEngine` (local-llama.ts, which alone
//   imports node-llama-cpp, and only when a real model is loaded, as nli.ts
//   imports onnxruntime-node), or `standInEngine`, a scripted stand-in that
//   answers from a hash of its request, for every test that has no weights.
import { createHash } from "node:crypto";
import {
  closeSync,
  createReadStream,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import {
  type Api,
  type AssistantMessage,
  type AssistantMessageEventStream,
  createAssistantMessageEventStream,
  createProvider,
  getSystemMessageText,
  type Model,
  type Provider,
  renderSystemMessageUpdate,
  type SimpleStreamOptions,
  type TextContent,
  type ToolCall,
  type TranscriptContext,
} from "@earendil-works/pi-ai";
import { canonicalJson, type ModelCall, type ModelRequest, sha256 } from "@engram/core";

/** The pi-ai provider id: `MODEL=local/<name>`. */
export const LOCAL_PROVIDER = "local";
/** The pi-ai API of every local model; the runner's seeded answer path accepts it. */
export const LOCAL_API = "engram-local";
/** The runtime every local reply depends on: part of every local model's fingerprint. */
export const LOCAL_RUNTIME = "node-llama-cpp@3.22.3";
/** This provider's version: raised when a change here can change a reply (the history it renders, a default). */
export const LOCAL_PROVIDER_VERSION = 3;
/** Where node-llama-cpp runs the model: its prebuilt CPU, CUDA and Vulkan binaries. */
export const LOCAL_BACKENDS = ["cpu", "cuda", "vulkan"] as const;
export type LocalBackend = (typeof LOCAL_BACKENDS)[number];

/** The registry, relative to this file. */
export const LOCAL_MODELS_FILE = resolve(
  import.meta.dirname,
  "../../../research/configs/local-models.json",
);

/** One local model: research/configs/local-models.json's entry. */
export interface LocalModelEntry {
  /** The name `MODEL=local/<name>` uses, and its folder under the models directory. */
  name: string;
  /** The Hugging Face repository and the revision the file is fetched at. */
  repository: string;
  revision: string;
  file: string;
  bytes: number;
  sha256: string;
  licence: string;
  base_model?: string;
  quantisation?: string;
  /** Load settings: the context length in tokens, the prompt batch, flash attention. */
  context_size: number;
  batch_size: number;
  flash_attention: boolean;
  /** The reply length when a request names none. */
  max_tokens: number;
  /** The model card's recommended sampling, for a request that names no temperature. */
  sampling: { temperature: number; top_p: number; top_k: number; min_p: number };
}

const HEX64 = /^[0-9a-f]{64}$/;
const SAFE_NAME = /^[a-z0-9][a-z0-9._-]*$/;

function checkEntry(value: unknown, at: string): LocalModelEntry {
  const e = value as Partial<LocalModelEntry>;
  const problems = [
    typeof e.name !== "string" || !SAFE_NAME.test(e.name) ? "name" : "",
    typeof e.repository !== "string" || !e.repository.includes("/") ? "repository" : "",
    typeof e.revision !== "string" || !/^[0-9a-f]{40}$/.test(e.revision) ? "revision" : "",
    typeof e.file !== "string" || !e.file.endsWith(".gguf") || e.file.includes("/") ? "file" : "",
    !Number.isSafeInteger(e.bytes) || (e.bytes as number) <= 0 ? "bytes" : "",
    typeof e.sha256 !== "string" || !HEX64.test(e.sha256) ? "sha256" : "",
    typeof e.licence !== "string" || e.licence === "" ? "licence" : "",
    !Number.isSafeInteger(e.context_size) ? "context_size" : "",
    !Number.isSafeInteger(e.batch_size) ? "batch_size" : "",
    typeof e.flash_attention !== "boolean" ? "flash_attention" : "",
    !Number.isSafeInteger(e.max_tokens) ? "max_tokens" : "",
    typeof e.sampling?.temperature !== "number" ||
    typeof e.sampling.top_p !== "number" ||
    typeof e.sampling.top_k !== "number" ||
    typeof e.sampling.min_p !== "number"
      ? "sampling"
      : "",
  ].filter((p) => p !== "");
  if (problems.length > 0)
    throw new Error(`${at}: a model entry with a bad ${problems.join(", ")}`);
  return e as LocalModelEntry;
}

/** The registered local models, checked. */
export function readLocalModels(path: string = LOCAL_MODELS_FILE): LocalModelEntry[] {
  const file = JSON.parse(readFileSync(path, "utf8")) as { models?: unknown[] };
  const models = (file.models ?? []).map((m) => checkEntry(m, path));
  const names = new Set(models.map((m) => m.name));
  if (names.size !== models.length) throw new Error(`${path}: two models share a name`);
  return models;
}

/** Where the weights live: ENGRAM_LOCAL_MODELS, or the checkout's .engram/models. */
export function localModelsDir(repo: string, env: NodeJS.ProcessEnv = process.env): string {
  const named = env.ENGRAM_LOCAL_MODELS?.trim();
  return named ? resolve(named) : join(repo, ".engram", "models");
}

/** One model's file under the models directory. */
export const localModelPath = (entry: LocalModelEntry, dir: string): string =>
  join(dir, entry.name, entry.file);

/** The backend ENGRAM_LOCAL_BACKEND names, cpu when unset. */
export function localBackend(env: NodeJS.ProcessEnv = process.env): LocalBackend {
  const named = env.ENGRAM_LOCAL_BACKEND?.trim() || "cpu";
  if (!(LOCAL_BACKENDS as readonly string[]).includes(named)) {
    throw new Error(`ENGRAM_LOCAL_BACKEND=${named} is not one of ${LOCAL_BACKENDS.join(", ")}`);
  }
  return named as LocalBackend;
}

/** What a local reply depends on besides its request, hashed into the model id. */
export function localBuild(
  entry: LocalModelEntry,
  backend: LocalBackend,
  runtime: string = LOCAL_RUNTIME,
  lora: readonly LocalLora[] = [],
) {
  return {
    // Each LoRA adapter by its file's sha256 and its scale (review fix pass): an
    // adapted call is another model, so it never shares a cache entry with a
    // plain one. Absent with no adapter, so a plain build's id is unchanged.
    ...(lora.length === 0 ? {} : { lora: lora.map((a) => ({ sha256: a.sha256, scale: a.scale })) }),
    provider: LOCAL_PROVIDER_VERSION,
    runtime,
    backend,
    sha256: entry.sha256,
    context_size: entry.context_size,
    batch_size: entry.batch_size,
    flash_attention: entry.flash_attention,
    max_tokens: entry.max_tokens,
    sampling: entry.sampling,
  };
}

/** `local/<name>/<backend>-<12 hex of the build>`: the model string every cache key of this build carries. */
export function localModelId(
  entry: LocalModelEntry,
  backend: LocalBackend,
  runtime: string = LOCAL_RUNTIME,
  lora: readonly LocalLora[] = [],
): string {
  const fingerprint = sha256(canonicalJson(localBuild(entry, backend, runtime, lora))).slice(0, 12);
  return `${LOCAL_PROVIDER}/${entry.name}/${backend}-${fingerprint}`;
}

/** Whether a `provider/model-id` string names a local model. */
export const isLocalModel = (model: string | undefined): boolean =>
  model?.split("/")[0] === LOCAL_PROVIDER;

export interface ResolvedLocalModel {
  /** The full id, `local/<name>/<backend>-<fingerprint>`. */
  id: string;
  entry: LocalModelEntry;
  backend: LocalBackend;
}

export interface ResolveLocalOptions {
  /** The LoRA adapters the build carries (card TW57); none by default. */
  lora?: readonly LocalLora[];
  /**
   * Check a full id's fingerprint against this build (default). A replay sets
   * it false: it reads a recorded build's folder and needs no weights, so
   * only the id's form and its registered name are checked (review fix pass).
   */
  checkBuild?: boolean;
}

/**
 * `local/<name>` resolved to the build ENGRAM_LOCAL_BACKEND names, or a full
 * id checked against the current build of its own backend. Refused: a name
 * the registry lacks, an unknown backend, a fingerprint of another build
 * (unless `checkBuild` is false).
 */
export function resolveLocalModel(
  model: string,
  env: NodeJS.ProcessEnv = process.env,
  models: readonly LocalModelEntry[] = readLocalModels(),
  options: ResolveLocalOptions = {},
): ResolvedLocalModel {
  const lora = options.lora ?? [];
  const [provider, name, build, ...rest] = model.split("/");
  if (provider !== LOCAL_PROVIDER || !name || rest.length > 0) {
    throw new Error(`${model} is not local/<name> or local/<name>/<backend>-<fingerprint>`);
  }
  const entry = models.find((m) => m.name === name);
  if (entry === undefined) {
    throw new Error(
      `no local model ${name} in research/configs/local-models.json (it lists ${models.map((m) => m.name).join(", ")})`,
    );
  }
  if (build === undefined) {
    const backend = localBackend(env);
    return { id: localModelId(entry, backend, LOCAL_RUNTIME, lora), entry, backend };
  }
  const parsed = /^(cpu|cuda|vulkan)-([0-9a-f]{12})$/.exec(build);
  if (parsed === null) throw new Error(`${model}: ${build} is not <backend>-<12 hex fingerprint>`);
  const backend = parsed[1] as LocalBackend;
  if (options.checkBuild === false) return { id: model, entry, backend };
  const id = localModelId(entry, backend, LOCAL_RUNTIME, lora);
  if (id !== model) {
    throw new Error(
      `${model}: its fingerprint ${parsed[2]} is not this build's (${id}); the GGUF, ${LOCAL_RUNTIME.split("@")[0]}'s version or a load setting changed, so name local/${name} to record afresh`,
    );
  }
  return { id, entry, backend };
}

// The weights on disk.

/** The pinned file is not on disk. */
export class LocalModelMissing extends Error {
  constructor(path: string, entry: LocalModelEntry) {
    super(
      `${path} is missing: the local model ${entry.name} is not on disk; fetch it once with make local-model NAME=${entry.name} (${(entry.bytes / 1e9).toFixed(1)} GB from ${entry.repository} at ${entry.revision.slice(0, 12)}, network)`,
    );
    this.name = "LocalModelMissing";
  }
}

async function fileSha256(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path, { highWaterMark: 1 << 22 }))
    hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** Files already checked in this process, by path, size and modification time. */
const verified = new Set<string>();

/**
 * The sidecar beside a verified file (review fix pass): its size, modification
 * time and sha256 when the hash was last checked, so a later check (a run's
 * load, `engram doctor`) rehashes 2.5 GB only when the file changed.
 */
export const verifiedSidecar = (path: string): string => `${path}.verified.json`;

/** Whether the sidecar vouches for `path` as it is now, with the pinned hash. */
export function sidecarVouches(path: string, sha: string): boolean {
  try {
    const stat = statSync(path);
    const side = JSON.parse(readFileSync(verifiedSidecar(path), "utf8")) as {
      bytes?: unknown;
      mtime_ms?: unknown;
      sha256?: unknown;
    };
    return side.bytes === stat.size && side.mtime_ms === stat.mtimeMs && side.sha256 === sha;
  } catch {
    return false;
  }
}

/** Records that `path`, as it is now, hashed to `sha`. Best effort: a read-only folder only costs a rehash. */
export function writeSidecar(path: string, sha: string): void {
  try {
    const stat = statSync(path);
    writeFileSync(
      verifiedSidecar(path),
      `${JSON.stringify({ bytes: stat.size, mtime_ms: stat.mtimeMs, sha256: sha }, null, 2)}
`,
    );
  } catch {
    // The next check hashes again.
  }
}

/**
 * The pinned file's path once it is on disk with the pinned size and sha256;
 * refused, naming the file, when it is missing or differs. The file is
 * hashed only when its sidecar does not vouch for it (`rehash` forces it),
 * and once per process while its size and time stay the same.
 */
export async function verifyLocalModel(
  entry: LocalModelEntry,
  dir: string,
  options: { rehash?: boolean } = {},
): Promise<string> {
  const path = localModelPath(entry, dir);
  if (!existsSync(path)) throw new LocalModelMissing(path, entry);
  const stat = statSync(path);
  if (stat.size !== entry.bytes) {
    throw new Error(
      `${path} has ${stat.size} bytes, not the pinned ${entry.bytes}; fetch it again with make local-model NAME=${entry.name}`,
    );
  }
  const seen = `${path}
${stat.size}
${stat.mtimeMs}
${entry.sha256}`;
  if (options.rehash !== true && (verified.has(seen) || sidecarVouches(path, entry.sha256))) {
    verified.add(seen);
    return path;
  }
  const got = await fileSha256(path);
  if (got !== entry.sha256) {
    throw new Error(
      `${path} has sha256 ${got}, not the pinned ${entry.sha256}; fetch it again with make local-model NAME=${entry.name}`,
    );
  }
  verified.add(seen);
  writeSidecar(path, got);
  return path;
}

/** The download URL of a pinned file: the Hub at the pinned revision. */
export const localModelUrl = (entry: LocalModelEntry): string =>
  `https://huggingface.co/${entry.repository}/resolve/${entry.revision}/${entry.file}`;

export interface FetchLocalOptions {
  env?: NodeJS.ProcessEnv;
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  log?: (line: string) => void;
}

/**
 * Fetches the pinned file into `dir` unless it is there and matches:
 * `kept` or `fetched`. The download goes to `<file>.download` and resumes it
 * when the server honours a range; its size and sha256 are checked before it
 * is moved into place, and a download that does not match is deleted.
 * Refused under ENGRAM_OFFLINE=1 whenever it would reach the network.
 */
export async function fetchLocalModel(
  entry: LocalModelEntry,
  dir: string,
  options: FetchLocalOptions = {},
): Promise<"kept" | "fetched"> {
  const env = options.env ?? process.env;
  const log = options.log ?? (() => {});
  const path = localModelPath(entry, dir);
  if (existsSync(path)) {
    try {
      await verifyLocalModel(entry, dir);
      return "kept";
    } catch (e) {
      log(`${(e as Error).message}; fetching it again`);
    }
  }
  const partial = `${path}.download`;
  // A download that finished before it could be checked (an interrupted run) is checked now, with no network.
  if (existsSync(partial) && statSync(partial).size === entry.bytes) {
    if ((await fileSha256(partial)) === entry.sha256) {
      renameSync(partial, path);
      writeSidecar(path, entry.sha256);
      return "fetched";
    }
    rmSync(partial);
  }
  if (env.ENGRAM_OFFLINE === "1") {
    throw new Error(
      `offline (ENGRAM_OFFLINE=1): ${path} is not on disk as pinned, and a local model is fetched only with the network on`,
    );
  }
  mkdirSync(join(dir, entry.name), { recursive: true });
  const url = localModelUrl(entry);
  const hash = createHash("sha256");
  let have = existsSync(partial) ? statSync(partial).size : 0;
  if (have > entry.bytes) {
    rmSync(partial);
    have = 0;
  }
  const get = options.fetch ?? fetch;
  const response = await get(url, have > 0 ? { headers: { Range: `bytes=${have}-` } } : {});
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  if (have > 0 && response.status === 206) {
    for await (const chunk of createReadStream(partial)) hash.update(chunk as Buffer);
    log(`resuming ${url} at ${have} of ${entry.bytes} bytes`);
  } else {
    have = 0;
    log(`fetching ${url} (${entry.bytes} bytes) into ${path}`);
  }
  const fd = openSync(partial, have > 0 ? "a" : "w");
  let bytes = have;
  let reported = Math.floor((bytes / entry.bytes) * 20);
  try {
    if (response.body === null) throw new Error(`${url}: no body`);
    for await (const chunk of Readable.fromWeb(response.body as never)) {
      const buffer = chunk as Buffer;
      hash.update(buffer);
      writeSync(fd, buffer);
      bytes += buffer.length;
      const step = Math.floor((bytes / entry.bytes) * 20);
      if (step > reported) {
        reported = step;
        log(`  ${Math.min(100, step * 5)} percent (${bytes} bytes)`);
      }
    }
  } finally {
    closeSync(fd);
  }
  const got = hash.digest("hex");
  if (bytes !== entry.bytes || got !== entry.sha256) {
    rmSync(partial, { force: true });
    throw new Error(
      `${url} gave ${bytes} bytes with sha256 ${got}, not the pinned ${entry.bytes} bytes and ${entry.sha256}; nothing was kept`,
    );
  }
  renameSync(partial, path);
  writeSidecar(path, got);
  return "fetched";
}

// The engine.

export interface LocalTool {
  name: string;
  description: string;
  /** The tool's JSON Schema, as declared. */
  parameters: Record<string, unknown>;
}

export interface LocalToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  /** The tool's result, once it came back. */
  result?: string;
}

/** One turn of the history a local model is given. */
export type LocalTurn =
  | { role: "system"; text: string }
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; calls: LocalToolCall[] };

/** A LoRA adapter attached for one call (card TW57). */
export interface LocalLora {
  /** The adapter's GGUF file. */
  path: string;
  /** Its weight: 0 turns it off, 1 is full strength. */
  scale: number;
  /** The file's sha256: part of the model id, checked before the adapter is attached. */
  sha256: string;
}

/** A LoRA adapter for `path` at `scale`, its file hashed now. */
export async function loraAdapter(path: string, scale: number): Promise<LocalLora> {
  return { path, scale, sha256: await fileSha256(path) };
}

/** Adapters already checked in this process, by path and hash. */
const loraChecked = new Set<string>();

/** Refuses an adapter whose file is missing or is not the file its sha256 names. */
export async function verifyLora(adapter: LocalLora): Promise<void> {
  const key = `${adapter.path}\n${adapter.sha256}`;
  if (loraChecked.has(key)) return;
  if (!existsSync(adapter.path)) throw new Error(`LoRA adapter ${adapter.path} is missing`);
  const got = await fileSha256(adapter.path);
  if (got !== adapter.sha256) {
    throw new Error(
      `LoRA adapter ${adapter.path} has sha256 ${got}, not the ${adapter.sha256} its model id names`,
    );
  }
  loraChecked.add(key);
}

/** Everything one local call is generated from. */
export interface LocalGeneration {
  turns: LocalTurn[];
  tools: LocalTool[];
  seed: number;
  temperature: number;
  topP: number;
  topK: number;
  minP: number;
  maxTokens: number;
  /** A JSON Schema the reply must match, enforced as a grammar. */
  schema?: Record<string, unknown>;
  lora: LocalLora[];
  signal?: AbortSignal;
}

export interface LocalGenerated {
  text: string;
  calls: { name: string; arguments: Record<string, unknown> }[];
  stop: "stop" | "length" | "toolUse";
  inputTokens: number;
  outputTokens: number;
  /** Milliseconds to the first generated token and in all, when the engine measures them. */
  firstTokenMs?: number;
  totalMs?: number;
}

/** What runs a local model: node-llama-cpp (`llamaEngine`) or the scripted stand-in. */
export interface LocalEngine {
  generate(generation: LocalGeneration): Promise<LocalGenerated>;
}

/** Builds the engine for one model file on one backend. */
export type LocalLoader = (
  entry: LocalModelEntry,
  path: string,
  backend: LocalBackend,
) => Promise<LocalEngine>;

/** Loaded engines by file and backend, so a run loads each model once. */
const engines = new Map<string, Promise<LocalEngine>>();

/** The default loader: node-llama-cpp, imported only now (local-llama.ts). */
const llamaLoader: LocalLoader = async (entry, path, backend) => {
  const { llamaEngine } = await import("./local-llama.ts");
  return llamaEngine(entry, path, backend);
};

export interface LocalEngineOptions {
  /** The repository whose .engram/models holds the weights, unless ENGRAM_LOCAL_MODELS names a folder. */
  repo?: string;
  env?: NodeJS.ProcessEnv;
  /** Another loader than node-llama-cpp's (tests). */
  load?: LocalLoader;
}

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

/** The engine for `entry` on `backend`, its file checked first; loaded once per process. */
export async function loadLocalEngine(
  entry: LocalModelEntry,
  backend: LocalBackend,
  options: LocalEngineOptions = {},
): Promise<LocalEngine> {
  const dir = localModelsDir(options.repo ?? REPO_ROOT, options.env ?? process.env);
  const path = await verifyLocalModel(entry, dir);
  const key = `${path}\n${backend}`;
  let engine = engines.get(key);
  if (engine === undefined) {
    engine = (options.load ?? llamaLoader)(entry, path, backend);
    engines.set(key, engine);
    engine.catch(() => engines.delete(key));
  }
  return engine;
}

// The scripted stand-in.

/** A stream of numbers drawn from a hash, so the stand-in is a pure function of its request. */
function draws(seedHex: string) {
  let counter = 0;
  return () => {
    const word = sha256(`${seedHex}:${counter++}`).slice(0, 8);
    return Number.parseInt(word, 16) / 0x1_0000_0000;
  };
}

/** A value of `schema` drawn from `next`: the required properties of an object, one item of an array. */
function sampleSchema(schema: unknown, next: () => number, depth = 0): unknown {
  const s = (schema ?? {}) as Record<string, unknown>;
  if (depth > 6) return null;
  if ("const" in s) return s.const;
  if (Array.isArray(s.enum)) return s.enum[Math.floor(next() * s.enum.length)];
  const options = (s.oneOf ?? s.anyOf) as unknown[] | undefined;
  if (Array.isArray(options) && options.length > 0)
    return sampleSchema(options[Math.floor(next() * options.length)], next, depth + 1);
  const type = Array.isArray(s.type) ? s.type[0] : s.type;
  switch (type) {
    case "object": {
      const properties = (s.properties ?? {}) as Record<string, unknown>;
      const required = Array.isArray(s.required)
        ? (s.required as string[])
        : Object.keys(properties);
      return Object.fromEntries(
        required.map((k) => [k, sampleSchema(properties[k], next, depth + 1)]),
      );
    }
    case "array":
      return [sampleSchema(s.items, next, depth + 1)];
    case "integer":
      return Math.floor(next() * 100);
    case "number":
      return Math.round(next() * 1000) / 1000;
    case "boolean":
      return next() < 0.5;
    case "null":
      return null;
    default:
      return `s-${Math.floor(next() * 0xffffff).toString(16)}`;
  }
}

/**
 * A scripted stand-in for a local model: a pure function of its whole
 * generation (history, tools, seed, sampling, schema, adapters). With a
 * schema it answers a value of the schema; with tools and a user turn last it
 * calls the first tool with arguments of its schema; else it answers text.
 * `seen` holds every generation it was given.
 */
export function standInEngine(): LocalEngine & { seen: LocalGeneration[] } {
  const seen: LocalGeneration[] = [];
  return {
    seen,
    async generate(generation) {
      seen.push(structuredClone({ ...generation, signal: undefined }));
      const { signal: _signal, ...hashed } = generation;
      const h = sha256(canonicalJson(hashed));
      const next = draws(h);
      const inputTokens = Math.ceil(canonicalJson(generation.turns).length / 4);
      const last = generation.turns.at(-1);
      if (generation.schema !== undefined) {
        const text = JSON.stringify(sampleSchema(generation.schema, next));
        return {
          text,
          calls: [],
          stop: "stop",
          inputTokens,
          outputTokens: Math.ceil(text.length / 4),
        };
      }
      const tool = generation.tools[0];
      if (tool !== undefined && last?.role === "user") {
        const args = sampleSchema(tool.parameters, next) as Record<string, unknown>;
        return {
          text: "",
          calls: [{ name: tool.name, arguments: args }],
          stop: "toolUse",
          inputTokens,
          outputTokens: Math.ceil(JSON.stringify(args).length / 4),
        };
      }
      const text = `stand-in reply ${h.slice(0, 16)}`;
      return {
        text,
        calls: [],
        stop: "stop",
        inputTokens,
        outputTokens: Math.ceil(text.length / 4),
      };
    },
  };
}

// Requests into generations.

const NO_SEED =
  "a local model call takes its seed from the request (samplingParams.seed through pi-ai), and this one had none (AGENTS.md rule 6)";

function checkSeed(seed: unknown): number {
  if (typeof seed !== "number" || !Number.isSafeInteger(seed)) throw new Error(NO_SEED);
  return seed;
}

/** The sampling of a call: the request's where it names one, else the model card's. */
function sampling(
  entry: LocalModelEntry,
  over: { temperature?: number; topP?: unknown; topK?: unknown; minP?: unknown },
) {
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return {
    temperature: num(over.temperature, entry.sampling.temperature),
    topP: num(over.topP, entry.sampling.top_p),
    topK: num(over.topK, entry.sampling.top_k),
    minP: num(over.minP, entry.sampling.min_p),
  };
}

/** The text of a pi-ai content list; an image is refused, since a local model here reads text only. */
function textOf(content: string | readonly { type: string; text?: string }[]): string {
  if (typeof content === "string") return content;
  return content
    .map((c) => {
      if (c.type === "text") return c.text ?? "";
      if (c.type === "image")
        throw new Error("a local model takes text only, and this call sent an image");
      return "";
    })
    .join("\n");
}

/**
 * The history, tools and options of one pi-ai call: system messages in place
 * (the first as the prompt, later ones rendered as updates), the tool set
 * replayed from their declarations, each assistant turn with its tool calls
 * and their results, every option that changes the answer.
 */
export function transcriptGeneration(
  entry: LocalModelEntry,
  context: TranscriptContext,
  options: SimpleStreamOptions | undefined,
  lora: readonly LocalLora[] = [],
): LocalGeneration {
  const params = (options?.samplingParams ?? {}) as Record<string, unknown>;
  const seed = checkSeed(params.seed);
  const turns: LocalTurn[] = [];
  const tools = new Map<string, LocalTool>();
  let seenSystem = false;
  for (const message of context.messages) {
    switch (message.role) {
      case "system": {
        const text = seenSystem
          ? renderSystemMessageUpdate(message)
          : getSystemMessageText(message);
        seenSystem = true;
        if (text.trim() !== "") turns.push({ role: "system", text });
        for (const removed of message.toolsRemoved ?? []) tools.delete(removed.name);
        for (const added of message.toolsAdded ?? []) {
          tools.set(added.name, {
            name: added.name,
            description: added.description,
            parameters: added.parameters as unknown as Record<string, unknown>,
          });
        }
        break;
      }
      case "user":
        turns.push({ role: "user", text: textOf(message.content) });
        break;
      case "assistant": {
        const text = message.content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("");
        const calls = message.content.flatMap((c) =>
          c.type === "toolCall"
            ? [{ id: c.id, name: c.name, arguments: c.arguments as Record<string, unknown> }]
            : [],
        );
        turns.push({ role: "assistant", text, calls });
        break;
      }
      case "toolResult": {
        const result = textOf(message.content);
        const owner = [...turns]
          .reverse()
          .find(
            (t): t is Extract<LocalTurn, { role: "assistant" }> =>
              t.role === "assistant" && t.calls.some((c) => c.id === message.toolCallId),
          );
        const call = owner?.calls.find((c) => c.id === message.toolCallId);
        if (call !== undefined) call.result = message.isError ? `Error: ${result}` : result;
        else turns.push({ role: "user", text: `[${message.toolName} result]\n${result}` });
        break;
      }
    }
  }
  const format = params.response_format as
    | { type?: string; json_schema?: { schema?: Record<string, unknown> } }
    | undefined;
  const schema = format?.type === "json_schema" ? format.json_schema?.schema : undefined;
  return {
    turns,
    tools: options?.toolChoice === "none" ? [] : [...tools.values()],
    seed,
    ...sampling(entry, {
      ...(options?.temperature === undefined ? {} : { temperature: options.temperature }),
      topP: params.top_p,
      topK: params.top_k,
      minP: params.min_p,
    }),
    maxTokens: options?.maxTokens ?? entry.max_tokens,
    ...(schema === undefined ? {} : { schema }),
    lora: [...lora],
    ...(options?.signal === undefined ? {} : { signal: options.signal }),
  };
}

/** The history and options of one ModelCall request. */
export function requestGeneration(
  entry: LocalModelEntry,
  request: ModelRequest,
  lora: readonly LocalLora[] = [],
): LocalGeneration {
  return {
    turns: [
      ...(request.system === undefined ? [] : [{ role: "system" as const, text: request.system }]),
      ...request.messages.map((m) =>
        m.role === "user"
          ? { role: "user" as const, text: m.content }
          : { role: "assistant" as const, text: m.content, calls: [] },
      ),
    ],
    tools: [],
    seed: checkSeed(request.seed),
    ...sampling(
      entry,
      request.temperature === undefined ? {} : { temperature: request.temperature },
    ),
    maxTokens: request.maxTokens ?? entry.max_tokens,
    ...(request.responseSchema === undefined ? {} : { schema: request.responseSchema.schema }),
    lora: [...lora],
  };
}

/** A schema reply that is not JSON is an error, never an answer: most often one cut at its token limit. */
function checkJson(reply: LocalGenerated, model: string): void {
  try {
    JSON.parse(reply.text);
  } catch {
    const cut =
      reply.stop === "length" ? " (the reply reached its token limit; raise maxTokens)" : "";
    throw new Error(
      `local model ${model} was asked for JSON and answered text that does not parse${cut}: ${reply.text.slice(0, 200)}`,
    );
  }
}

export interface LocalCallOptions extends LocalEngineOptions {
  /** A fixed engine instead of loading one (tests, the stand-in). */
  engine?: LocalEngine;
  /** LoRA adapters attached to every call of this ModelCall. */
  lora?: readonly LocalLora[];
  models?: readonly LocalModelEntry[];
}

/** The model of a request, checked to be this process's build of a registered model. */
function buildOf(model: string, options: LocalCallOptions): ResolvedLocalModel {
  const env = options.env ?? process.env;
  const lora = options.lora ?? [];
  const resolved = resolveLocalModel(model, env, options.models ?? readLocalModels(), {
    lora,
    checkBuild: false,
  });
  const backend = localBackend(env);
  const here = localModelId(resolved.entry, backend, LOCAL_RUNTIME, lora);
  if (model !== here) {
    throw new Error(
      `${model} is not this process's build of ${resolved.entry.name}${lora.length === 0 ? "" : ` with its ${lora.length} LoRA adapter(s)`}: it runs ${here} (ENGRAM_LOCAL_BACKEND=${backend}); a request names the build it runs on, ${here}, so its cache key does`,
    );
  }
  return { ...resolved, id: here, backend };
}

/**
 * A ModelCall on a local model: each request names its build in full (a
 * request for `local/<name>` alone is refused, so every cache key carries the
 * build); cost zero. Wrap it in `cached` like any other ModelCall.
 */
export function localModelCall(options: LocalCallOptions = {}): ModelCall {
  return async (request) => {
    const { entry, backend } = buildOf(request.model, options);
    const engine = options.engine ?? (await loadLocalEngine(entry, backend, options));
    const reply = await engine.generate(requestGeneration(entry, request, options.lora));
    if (reply.calls.length > 0) {
      throw new Error(`local model ${request.model} called a tool, and this call declared none`);
    }
    if (request.responseSchema !== undefined) checkJson(reply, request.model);
    return {
      text: reply.text,
      usage: { input_tokens: reply.inputTokens, output_tokens: reply.outputTokens, cost_usd: 0 },
    };
  };
}

// The pi-ai provider.

const ZERO_COST = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
const ZERO_USAGE = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  cost: { ...ZERO_COST, total: 0 },
};

/** The pi-ai model of one registered model on one backend. */
function piModel(
  entry: LocalModelEntry,
  backend: LocalBackend,
  lora: readonly LocalLora[] = [],
): Model<Api> {
  return {
    id: localModelId(entry, backend, LOCAL_RUNTIME, lora).slice(LOCAL_PROVIDER.length + 1),
    name: `${entry.name} (${backend}, node-llama-cpp)`,
    api: LOCAL_API,
    provider: LOCAL_PROVIDER,
    baseUrl: "local://node-llama-cpp",
    reasoning: false,
    input: ["text"],
    cost: ZERO_COST,
    contextWindow: entry.context_size,
    maxTokens: entry.max_tokens,
  } as Model<Api>;
}

/** Tool call ids that never repeat in one session: `call-<n>`, counting every earlier call. */
function callIds(context: TranscriptContext, count: number): string[] {
  const before = context.messages.reduce(
    (n, m) =>
      n + (m.role === "assistant" ? m.content.filter((c) => c.type === "toolCall").length : 0),
    0,
  );
  return Array.from({ length: count }, (_, i) => `call-${before + i + 1}`);
}

function emit(stream: AssistantMessageEventStream, message: AssistantMessage): void {
  const partial: AssistantMessage = { ...message, content: [] };
  stream.push({ type: "start", partial: { ...partial } });
  message.content.forEach((block, index) => {
    partial.content = [...partial.content, block];
    if (block.type === "text") {
      stream.push({ type: "text_start", contentIndex: index, partial: { ...partial } });
      stream.push({
        type: "text_delta",
        contentIndex: index,
        delta: block.text,
        partial: { ...partial },
      });
      stream.push({
        type: "text_end",
        contentIndex: index,
        content: block.text,
        partial: { ...partial },
      });
    } else if (block.type === "toolCall") {
      stream.push({ type: "toolcall_start", contentIndex: index, partial: { ...partial } });
      stream.push({
        type: "toolcall_end",
        contentIndex: index,
        toolCall: block,
        partial: { ...partial },
      });
    }
  });
  stream.push({ type: "done", reason: message.stopReason as "stop", message });
  stream.end(message);
}

export interface LocalProviderOptions extends LocalEngineOptions {
  /** A fixed engine instead of loading one (tests, the stand-in). */
  engine?: LocalEngine;
  models?: readonly LocalModelEntry[];
  /** LoRA adapters every model of this provider carries, in its id (card TW57). */
  lora?: readonly LocalLora[];
}

/**
 * The `local` pi-ai provider: every registered model under the build
 * ENGRAM_LOCAL_BACKEND names, keyless, at no cost. A call loads the engine
 * on first use (its file checked by sha256), takes its seed from
 * `samplingParams.seed` (refused without one), and answers text, tool calls,
 * or JSON to an OpenAI `response_format` schema. A failure, a missing file
 * among them, is an error reply naming it, as pi-ai reports a provider's.
 */
export function localProvider(options: LocalProviderOptions = {}): {
  provider: Provider;
  models: Model<Api>[];
} {
  const env = options.env ?? process.env;
  const entries = options.models ?? readLocalModels();
  const backend = localBackend(env);
  const lora = options.lora ?? [];
  const models = entries.map((e) => piModel(e, backend, lora));
  const run = (model: Model<Api>, context: TranscriptContext, stream?: SimpleStreamOptions) => {
    const out = createAssistantMessageEventStream();
    const base = {
      role: "assistant" as const,
      api: model.api,
      provider: model.provider,
      model: model.id,
      timestamp: Date.now(),
    };
    queueMicrotask(async () => {
      try {
        const entry = entries.find((e) => piModel(e, backend, lora).id === model.id);
        if (entry === undefined)
          throw new Error(`no local model ${model.provider}/${model.id} on ${backend}`);
        const generation = transcriptGeneration(entry, context, stream, lora);
        const engine =
          options.engine ?? (await loadLocalEngine(entry, backend, { ...options, env }));
        const reply = await engine.generate(generation);
        if (generation.schema !== undefined) checkJson(reply, `${model.provider}/${model.id}`);
        const ids = callIds(context, reply.calls.length);
        const content: (TextContent | ToolCall)[] = [
          ...(reply.text === "" ? [] : [{ type: "text" as const, text: reply.text }]),
          ...reply.calls.map((c, i) => ({
            type: "toolCall" as const,
            id: ids[i] as string,
            name: c.name,
            arguments: c.arguments as ToolCall["arguments"],
          })),
        ];
        emit(out, {
          ...base,
          content,
          usage: {
            ...ZERO_USAGE,
            input: reply.inputTokens,
            output: reply.outputTokens,
            totalTokens: reply.inputTokens + reply.outputTokens,
          },
          stopReason:
            reply.calls.length > 0 ? "toolUse" : reply.stop === "length" ? "length" : "stop",
        });
      } catch (e) {
        const aborted = stream?.signal?.aborted === true;
        const error: AssistantMessage = {
          ...base,
          content: [],
          usage: ZERO_USAGE,
          stopReason: aborted ? "aborted" : "error",
          errorMessage: (e as Error).message,
        };
        out.push({ type: "error", reason: error.stopReason as "error", error });
        out.end(error);
      }
    });
    return out;
  };
  const provider = createProvider({
    id: LOCAL_PROVIDER,
    name: "Local models (node-llama-cpp)",
    auth: {
      apiKey: { name: "none (a local model needs no key)", resolve: async () => ({ auth: {} }) },
    },
    models,
    api: { stream: run, streamSimple: run },
  });
  return { provider, models };
}

// Card TW48: a local model as one more pi-ai provider, `local`, in process on
// node-llama-cpp. Everything here runs with no weights on disk: the provider's
// contract on a scripted stand-in engine (seeded, schema output, tool calls,
// LoRA per call, no cost), the model id that names the build in every cache
// key, and the refusals when the file is missing or its hash is wrong. One
// opt-in smoke test loads the pinned GGUF when it is present and is skipped,
// with its reason printed, when it is not. Nothing here reaches the network.
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type Context, createModels } from "@earendil-works/pi-ai";
import type { ModelRequest } from "@engram/core";
import { afterAll, describe, expect, test } from "vitest";
import { cached, cacheKey, memoryCache } from "../src/cached.ts";
import {
  fetchLocalModel,
  LOCAL_API,
  LOCAL_PROVIDER,
  LOCAL_RUNTIME,
  LocalModelMissing,
  localModelCall,
  localModelId,
  localModelPath,
  localModelsDir,
  localProvider,
  loraAdapter,
  readLocalModels,
  resolveLocalModel,
  sidecarVouches,
  standInEngine,
  verifiedSidecar,
  verifyLocalModel,
} from "../src/local.ts";

const REPO = resolve(import.meta.dirname, "../../..");
const temp: string[] = [];
const fresh = () => {
  const dir = mkdtempSync(join(tmpdir(), "engram-tw48-"));
  temp.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of temp) rmSync(dir, { recursive: true, force: true });
});

const [QWEN] = readLocalModels();
if (QWEN === undefined) throw new Error("research/configs/local-models.json lists no model");
const CPU = localModelId(QWEN, "cpu");
const sha = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");

const VERDICT = {
  name: "verdict",
  schema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["flag", "pass"] },
      reason: { type: "string", maxLength: 80 },
      confidence: { type: "number" },
    },
    required: ["verdict", "reason", "confidence"],
    additionalProperties: false,
  },
};

const request = (over: Partial<ModelRequest> = {}): ModelRequest => ({
  model: CPU,
  system: "You judge one memory item.",
  messages: [{ role: "user", content: "Is 'the release is on 3 March' supported?" }],
  seed: 1,
  ...over,
});

describe("the registry of local models", () => {
  test("pins each model's repository, revision, file, size, sha256 and licence", () => {
    expect(QWEN.name).toBe("qwen3-4b-instruct-2507-q4_k_m");
    expect(QWEN.repository).toBe("unsloth/Qwen3-4B-Instruct-2507-GGUF");
    expect(QWEN.revision).toMatch(/^[0-9a-f]{40}$/);
    expect(QWEN.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(QWEN.bytes).toBeGreaterThan(1_000_000_000);
    expect(QWEN.licence).toBe("Apache-2.0");
  });

  test("the weights live under .engram/models, or ENGRAM_LOCAL_MODELS when it is set", () => {
    expect(localModelsDir(REPO, {})).toBe(join(REPO, ".engram", "models"));
    const elsewhere = fresh();
    expect(localModelsDir(REPO, { ENGRAM_LOCAL_MODELS: elsewhere })).toBe(resolve(elsewhere));
    expect(localModelPath(QWEN, elsewhere)).toBe(join(elsewhere, QWEN.name, QWEN.file));
  });
});

describe("the model id names the build, so the cache key does", () => {
  test("local/<name>/<backend>-<fingerprint>", () => {
    expect(CPU).toMatch(/^local\/qwen3-4b-instruct-2507-q4_k_m\/cpu-[0-9a-f]{12}$/);
    expect(CPU.split("/")[0]).toBe(LOCAL_PROVIDER);
  });

  test("another backend, another file hash or another runtime is another model id and another key", () => {
    const ids = [
      CPU,
      localModelId(QWEN, "cuda"),
      localModelId(QWEN, "vulkan"),
      localModelId({ ...QWEN, sha256: "0".repeat(64) }, "cpu"),
      localModelId(QWEN, "cpu", "node-llama-cpp@0.0.0"),
      localModelId({ ...QWEN, sampling: { ...QWEN.sampling, temperature: 0 } }, "cpu"),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    const context = { item: "i", condition: "C5", preset: "medium", store: "fake" };
    const keys = ids.map((model) => cacheKey(context, request({ model })));
    expect(new Set(keys).size).toBe(keys.length);
    expect(localModelId(QWEN, "cpu", LOCAL_RUNTIME)).toBe(CPU);
  });

  test("MODEL=local/<name> resolves to the build ENGRAM_LOCAL_BACKEND names, cpu by default", () => {
    const short = `local/${QWEN.name}`;
    expect(resolveLocalModel(short, {}).id).toBe(CPU);
    expect(resolveLocalModel(short, { ENGRAM_LOCAL_BACKEND: "cuda" }).id).toBe(
      localModelId(QWEN, "cuda"),
    );
    expect(resolveLocalModel(CPU, {}).id).toBe(CPU);
    expect(() => resolveLocalModel("local/no-such-model", {})).toThrow(/no local model/);
    expect(() => resolveLocalModel(short, { ENGRAM_LOCAL_BACKEND: "metal" })).toThrow(
      /ENGRAM_LOCAL_BACKEND/,
    );
    expect(() => resolveLocalModel(`local/${QWEN.name}/cpu-000000000000`, {})).toThrow(
      /fingerprint/,
    );
  });
});

describe("the provider's contract on a scripted stand-in engine", () => {
  test("a request with a seed and a JSON schema gets a reply that parses to the schema", async () => {
    const call = localModelCall({ engine: standInEngine() });
    const reply = await call(request({ responseSchema: VERDICT }));
    const parsed = JSON.parse(reply.text) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual(["confidence", "reason", "verdict"]);
    expect(["flag", "pass"]).toContain(parsed.verdict);
    expect(typeof parsed.reason).toBe("string");
    expect(typeof parsed.confidence).toBe("number");
  });

  test("the same seed and prompt give the same reply; another seed another", async () => {
    const call = localModelCall({ engine: standInEngine() });
    const a = await call(request());
    const b = await localModelCall({ engine: standInEngine() })(request());
    const c = await call(request({ seed: 2 }));
    expect(b.text).toBe(a.text);
    expect(c.text).not.toBe(a.text);
  });

  test("the seed and sampling reach the engine; a request with no temperature takes the model's", async () => {
    const engine = standInEngine();
    await localModelCall({ engine })(request({ seed: 9 }));
    await localModelCall({ engine })(request({ seed: 9, temperature: 0, maxTokens: 12 }));
    expect(engine.seen[0]).toMatchObject({ seed: 9, temperature: 0.7, topP: 0.8, topK: 20 });
    expect(engine.seen[0]?.maxTokens).toBe(QWEN.max_tokens);
    expect(engine.seen[1]).toMatchObject({ seed: 9, temperature: 0, maxTokens: 12 });
  });

  test("costs nothing, and counts its tokens", async () => {
    const reply = await localModelCall({ engine: standInEngine() })(request());
    expect(reply.usage.cost_usd).toBe(0);
    expect(reply.usage.input_tokens).toBeGreaterThan(0);
    expect(reply.usage.output_tokens).toBeGreaterThan(0);
  });

  test("refuses a request that does not name the build it runs on", async () => {
    const call = localModelCall({ engine: standInEngine() });
    await expect(call(request({ model: `local/${QWEN.name}` }))).rejects.toThrow(CPU);
    await expect(call(request({ model: localModelId(QWEN, "cuda") }))).rejects.toThrow(/cuda/);
  });

  test("LoRA adapters are attached per call, each with its scale, and named in the model id", async () => {
    const engine = standInEngine();
    const file = join(fresh(), "dana.gguf");
    writeFileSync(file, "adapter weights");
    const adapter = await loraAdapter(file, 0.5);
    const lora = [adapter];
    expect(adapter.sha256).toBe(sha("adapter weights"));
    const adapted = localModelId(QWEN, "cpu", LOCAL_RUNTIME, lora);
    expect(adapted).toMatch(/^local\/qwen3-4b-instruct-2507-q4_k_m\/cpu-[0-9a-f]{12}$/);
    expect(adapted).not.toBe(CPU);
    expect(localModelId(QWEN, "cpu", LOCAL_RUNTIME, [{ ...adapter, scale: 1 }])).not.toBe(adapted);
    await localModelCall({ engine, lora })(request({ model: adapted }));
    await localModelCall({ engine })(request());
    expect(engine.seen[0]?.lora).toEqual(lora);
    expect(engine.seen[1]?.lora).toEqual([]);
  });

  test("an adapted call never answers from a plain call's cassette, nor names the plain build (review fix pass)", async () => {
    const file = join(fresh(), "dana.gguf");
    writeFileSync(file, "adapter weights");
    const lora = [await loraAdapter(file, 0.5)];
    const cache = memoryCache();
    const context = { item: "i", condition: "C5", preset: "medium", store: "fake" };
    const plain = cached(localModelCall({ engine: standInEngine() }), {
      cache,
      context,
      offline: false,
    });
    await plain(request());
    const engine = standInEngine();
    const adapted = cached(localModelCall({ engine, lora }), { cache, context, offline: false });
    await adapted(request({ model: localModelId(QWEN, "cpu", LOCAL_RUNTIME, lora) }));
    expect(engine.seen).toHaveLength(1);
    await expect(localModelCall({ engine, lora })(request())).rejects.toThrow(/LoRA adapter/);
  });

  test("goes through the cache like any model call: a rerun makes zero new calls", async () => {
    const engine = standInEngine();
    const cache = memoryCache();
    const context = { item: "i", condition: "C5", preset: "medium", store: "fake" };
    const call = cached(localModelCall({ engine }), { cache, context, offline: false });
    const first = await call(request());
    const replay = cached(localModelCall({ engine }), { cache, context, offline: true });
    expect(await replay(request())).toEqual(first);
    expect(engine.seen).toHaveLength(1);
  });
});

describe("the pi-ai provider", () => {
  const models = () => {
    const engine = standInEngine();
    const runtime = createModels();
    const local = localProvider({ repo: REPO, env: {}, engine });
    runtime.setProvider(local.provider);
    const model = runtime.getModel(LOCAL_PROVIDER, CPU.slice(LOCAL_PROVIDER.length + 1));
    if (model === undefined) throw new Error(`${CPU} did not resolve`);
    return { runtime, model, engine };
  };
  const ask: Context = {
    systemPrompt: "Answer from memory.",
    messages: [{ role: "user", content: "What did Dana decide?", timestamp: 0 }],
  };

  test("lists each registered model under the current build, on its own API, at no cost", () => {
    const { model } = models();
    expect(model.api).toBe(LOCAL_API);
    expect(model.cost).toEqual({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
    expect(model.contextWindow).toBe(QWEN.context_size);
  });

  test("answers a seeded call, and refuses an unseeded one (AGENTS.md rule 6)", async () => {
    const { runtime, model } = models();
    const seeded = await runtime.completeSimple(model, ask, { samplingParams: { seed: 3 } });
    expect(seeded.stopReason).toBe("stop");
    expect(seeded.content[0]).toMatchObject({ type: "text" });
    expect(seeded.usage.cost.total).toBe(0);
    const unseeded = await runtime.completeSimple(model, ask);
    expect(unseeded.stopReason).toBe("error");
    expect(unseeded.errorMessage).toMatch(/seed/);
  });

  test("honours an OpenAI json_schema response format, as the judge sends it", async () => {
    const { runtime, model } = models();
    const reply = await runtime.completeSimple(model, ask, {
      samplingParams: {
        seed: 3,
        response_format: { type: "json_schema", json_schema: { ...VERDICT, strict: true } },
      },
    });
    const text = reply.content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("");
    expect(Object.keys(JSON.parse(text) as object).sort()).toEqual([
      "confidence",
      "reason",
      "verdict",
    ]);
  });

  test("calls a declared tool, with a stable id and arguments of the tool's schema", async () => {
    const { runtime, model, engine } = models();
    const withTool: Context = {
      ...ask,
      tools: [
        {
          name: "memory_read",
          description: "Read memory.",
          parameters: {
            type: "object",
            properties: { query: { type: "string" } },
            required: ["query"],
          } as never,
        },
      ],
    };
    const reply = await runtime.completeSimple(model, withTool, { samplingParams: { seed: 1 } });
    expect(reply.stopReason).toBe("toolUse");
    const call = reply.content.find((c) => c.type === "toolCall");
    expect(call).toMatchObject({ type: "toolCall", name: "memory_read", id: "call-1" });
    expect(typeof (call as unknown as { arguments: { query: unknown } }).arguments.query).toBe(
      "string",
    );
    expect(engine.seen[0]?.tools.map((t) => t.name)).toEqual(["memory_read"]);
  });
});

describe("the weights on disk", () => {
  const tiny = (bytes: string) => ({ ...QWEN, bytes: bytes.length, sha256: sha(bytes) });

  test("a missing file is refused, naming the file and the command that fetches it", async () => {
    const dir = fresh();
    const missing = verifyLocalModel(QWEN, dir);
    await expect(missing).rejects.toThrow(LocalModelMissing);
    await expect(verifyLocalModel(QWEN, dir)).rejects.toThrow(localModelPath(QWEN, dir));
    await expect(verifyLocalModel(QWEN, dir)).rejects.toThrow(/make local-model/);
  });

  test("a file of another size or hash is refused, naming both hashes", async () => {
    const dir = fresh();
    const entry = tiny("the pinned weights");
    const path = localModelPath(entry, dir);
    mkdirSync(join(dir, entry.name));
    writeFileSync(path, "other weights");
    await expect(verifyLocalModel(entry, dir)).rejects.toThrow(/bytes/);
    writeFileSync(path, "the pinned weightz");
    await expect(verifyLocalModel(entry, dir)).rejects.toThrow(entry.sha256);
    await expect(verifyLocalModel(entry, dir)).rejects.toThrow(sha("the pinned weightz"));
    writeFileSync(path, "the pinned weights");
    await expect(verifyLocalModel(entry, dir)).resolves.toBe(path);
  });

  test("a verified file gets a sidecar, and a later check trusts it until the file changes (review fix pass)", async () => {
    const dir = fresh();
    const entry = tiny("the pinned weights");
    const path = localModelPath(entry, dir);
    mkdirSync(join(dir, entry.name));
    writeFileSync(path, "the pinned weights");
    expect(sidecarVouches(path, entry.sha256)).toBe(false);
    await verifyLocalModel(entry, dir);
    expect(existsSync(verifiedSidecar(path))).toBe(true);
    expect(sidecarVouches(path, entry.sha256)).toBe(true);
    expect(sidecarVouches(path, "0".repeat(64))).toBe(false);
    // Same size, other bytes, a later time: the sidecar no longer vouches, and the check rehashes.
    writeFileSync(path, "the pinned weightz");
    const later = new Date(Date.now() + 5000);
    utimesSync(path, later, later);
    expect(sidecarVouches(path, entry.sha256)).toBe(false);
    await expect(verifyLocalModel(entry, dir)).rejects.toThrow(/sha256/);
  });

  test("the real provider under ENGRAM_OFFLINE=1 with no file answers an error naming the file, and fetches nothing", async () => {
    const dir = fresh();
    const runtime = createModels();
    const env = { ENGRAM_OFFLINE: "1", ENGRAM_LOCAL_MODELS: dir };
    runtime.setProvider(localProvider({ repo: REPO, env }).provider);
    const model = runtime.getModel(LOCAL_PROVIDER, CPU.slice(LOCAL_PROVIDER.length + 1));
    if (model === undefined) throw new Error(`${CPU} did not resolve`);
    const reply = await runtime.completeSimple(
      model,
      { messages: [{ role: "user", content: "hello", timestamp: 0 }] },
      { samplingParams: { seed: 1 } },
    );
    expect(reply.stopReason).toBe("error");
    expect(reply.errorMessage).toContain(localModelPath(QWEN, dir));
    expect(readdirSync(dir)).toEqual([]);
  });

  test("the fetch is refused under ENGRAM_OFFLINE=1", async () => {
    const dir = fresh();
    let fetched = 0;
    const fetch = async () => {
      fetched++;
      return new Response("x");
    };
    await expect(
      fetchLocalModel(tiny("x"), dir, { env: { ENGRAM_OFFLINE: "1" }, fetch }),
    ).rejects.toThrow(/ENGRAM_OFFLINE=1/);
    expect(fetched).toBe(0);
  });

  test("the fetch keeps nothing whose hash differs, places a file that matches, and keeps it after", async () => {
    const dir = fresh();
    const entry = tiny("the pinned weights");
    const urls: string[] = [];
    const serve = (body: string) => async (url: string | URL | Request) => {
      urls.push(String(url));
      return new Response(body);
    };
    await expect(
      fetchLocalModel(entry, dir, { env: {}, fetch: serve("the pinned weightz") }),
    ).rejects.toThrow(/sha256/);
    expect(existsSync(localModelPath(entry, dir))).toBe(false);
    expect(readdirSync(join(dir, entry.name))).toEqual([]);

    expect(await fetchLocalModel(entry, dir, { env: {}, fetch: serve("the pinned weights") })).toBe(
      "fetched",
    );
    expect(urls.at(-1)).toBe(
      `https://huggingface.co/${QWEN.repository}/resolve/${QWEN.revision}/${QWEN.file}`,
    );
    expect(await fetchLocalModel(entry, dir, { env: { ENGRAM_OFFLINE: "1" } })).toBe("kept");
  });
});

// The opt-in smoke test: the pinned GGUF, when it is on disk, loaded by
// node-llama-cpp on ENGRAM_LOCAL_BACKEND (cpu by default) and asked twice with
// one seed. Skipped, with its reason printed, when the file is absent.
const SMOKE_DIR = localModelsDir(REPO, process.env);
const SMOKE_FILE = localModelPath(QWEN, SMOKE_DIR);
const smokeSkip = existsSync(SMOKE_FILE)
  ? undefined
  : `${SMOKE_FILE} is not on disk; make local-model fetches it (about ${Math.round(QWEN.bytes / 1e9)} GB) and the smoke test then runs`;
if (smokeSkip !== undefined) console.info(`TW48 smoke test skipped: ${smokeSkip}`);

describe("the real local model (opt-in: runs only when the pinned GGUF is on disk)", () => {
  test.skipIf(smokeSkip !== undefined)(
    "loads the pinned GGUF, answers to a JSON schema, and repeats itself under one seed",
    async () => {
      const env = { ...process.env };
      const { id } = resolveLocalModel(`local/${QWEN.name}`, env);
      const call = localModelCall({ repo: REPO, env });
      const ask = request({ model: id, seed: 7, maxTokens: 160, responseSchema: VERDICT });
      const first = await call(ask);
      const second = await call(ask);
      const parsed = JSON.parse(first.text) as Record<string, unknown>;
      expect(["flag", "pass"]).toContain(parsed.verdict);
      expect(second.text).toBe(first.text);
      expect(first.usage.output_tokens).toBeGreaterThan(0);
    },
    600_000,
  );

  test.skipIf(smokeSkip !== undefined)(
    "a tool turn under the hermes grammar is a well-formed call to a declared tool, never a call written as text",
    async () => {
      const runtime = createModels();
      runtime.setProvider(localProvider({ repo: REPO, env: { ...process.env } }).provider);
      const { id } = resolveLocalModel(`local/${QWEN.name}`, process.env);
      const model = runtime.getModel(LOCAL_PROVIDER, id.slice(LOCAL_PROVIDER.length + 1));
      if (model === undefined) throw new Error(`${id} did not resolve`);
      const reply = await runtime.completeSimple(
        model,
        {
          systemPrompt:
            "You know nothing yourself: every fact is in memory. Always call the memory_read tool first, then answer from what it returns.",
          messages: [
            {
              role: "user",
              content: "What was Dana's decision about the release date?",
              timestamp: 0,
            },
          ],
          tools: [
            {
              name: "memory_read",
              description: "Read the memory items matching a query.",
              parameters: {
                type: "object",
                properties: { query: { type: "string" } },
                required: ["query"],
              } as never,
            },
          ],
        },
        { samplingParams: { seed: 1 }, maxTokens: 160 },
      );
      expect(reply.stopReason, reply.errorMessage).toBe("toolUse");
      const call = reply.content.find((c) => c.type === "toolCall");
      expect(call).toMatchObject({ type: "toolCall", name: "memory_read" });
      expect(reply.content.some((c) => c.type === "text" && c.text.includes('"name"'))).toBe(false);
    },
    600_000,
  );
});

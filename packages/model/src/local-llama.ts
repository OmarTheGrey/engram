// The real local engine (card TW48): node-llama-cpp 3.22.3 (MIT) running one
// GGUF file in process on its prebuilt CPU, CUDA or Vulkan binary. This is the
// only file that imports node-llama-cpp, and local.ts imports it only when a
// real model is loaded, never in a test without weights or in a replay.
//
// - No network and no compiler: `build: "never"` and `skipDownload: true`, so a
//   missing prebuilt binary is an error rather than a download or a build.
// - One call at a time per model, each on an empty context sequence: the
//   prompt is evaluated afresh, so a reply depends on its request alone and
//   never on the prefix an earlier call left in the cache (determinism over
//   speed; a call re-reads its whole prompt).
// - Tools through node-llama-cpp's function calling, rendered by the model's
//   own chat template (`chatWrapper: "auto"`); a JSON Schema through a grammar.
//   node-llama-cpp's schema language lists every property of an object as
//   present, so a property the schema does not require is offered as its type
//   or null, and a null the model gives it is dropped from the arguments.
// - A prompt longer than the context is an error, never a silent cut of the
//   history (the context shift strategy refuses).
// - LoRA adapters per call: one context per set of adapters and scales.
import type {
  ChatHistoryItem,
  ChatModelFunctionCall,
  ChatModelFunctions,
  ChatModelResponse,
  GbnfJsonSchema,
  LlamaContext,
  LlamaContextSequence,
  LlamaGrammar,
} from "node-llama-cpp";
import {
  LOCAL_RUNTIME,
  type LocalBackend,
  type LocalEngine,
  type LocalGenerated,
  type LocalGeneration,
  type LocalLora,
  type LocalModelEntry,
  type LocalTurn,
} from "./local.ts";

/** JSON Schema keywords node-llama-cpp's grammar takes, beside the structural ones handled below. */
const KEEP = new Set([
  "type",
  "description",
  "const",
  "enum",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
]);
const FORMATS = new Set(["date-time", "time", "date"]);
/** The types a schema with no type allows, as node-llama-cpp spells them. */
const ANY: unknown = { type: ["string", "number", "boolean", "null"] };

/**
 * A JSON Schema rewritten into node-llama-cpp's subset: `anyOf` as `oneOf`,
 * each property the schema does not require offered as its type or null,
 * keywords the grammar does not take (patterns, bounds on numbers, `$schema`)
 * left out. The reply is still checked by whoever reads it.
 */
export function gbnfSchema(schema: unknown): unknown {
  if (schema === true || schema === undefined || schema === null) return ANY;
  if (typeof schema !== "object") return ANY;
  const s = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s)) if (KEEP.has(k)) out[k] = v;
  if (typeof s.format === "string" && FORMATS.has(s.format)) out.format = s.format;
  const options = (s.oneOf ?? s.anyOf) as unknown[] | undefined;
  if (Array.isArray(options)) out.oneOf = options.map(gbnfSchema);
  if (s.$defs !== undefined && typeof s.$defs === "object") {
    out.$defs = Object.fromEntries(
      Object.entries(s.$defs as Record<string, unknown>).map(([k, v]) => [k, gbnfSchema(v)]),
    );
  }
  if (typeof s.$ref === "string") out.$ref = s.$ref;
  if (s.properties !== undefined && typeof s.properties === "object") {
    const required = new Set(Array.isArray(s.required) ? (s.required as string[]) : []);
    out.properties = Object.fromEntries(
      Object.entries(s.properties as Record<string, unknown>).map(([k, v]) => [
        k,
        required.has(k) ? gbnfSchema(v) : { oneOf: [gbnfSchema(v), { type: "null" }] },
      ]),
    );
    out.type ??= "object";
  }
  if (s.additionalProperties !== undefined) {
    out.additionalProperties =
      typeof s.additionalProperties === "boolean"
        ? s.additionalProperties
        : gbnfSchema(s.additionalProperties);
  }
  if (s.items !== undefined) out.items = gbnfSchema(s.items);
  if (Array.isArray(s.prefixItems)) out.prefixItems = s.prefixItems.map(gbnfSchema);
  const structural = ["type", "const", "enum", "oneOf", "$ref"].some((k) => k in out);
  return structural ? out : { ...out, ...(ANY as object) };
}

/** `value` with each null the schema's object does not require removed, at every depth. */
export function dropOptionalNulls(value: unknown, schema: unknown): unknown {
  if (value === null || typeof value !== "object" || schema === null || typeof schema !== "object")
    return value;
  const s = schema as Record<string, unknown>;
  if (Array.isArray(value)) return value.map((v) => dropOptionalNulls(v, s.items));
  const properties = (s.properties ?? {}) as Record<string, unknown>;
  const required = new Set(Array.isArray(s.required) ? (s.required as string[]) : []);
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([k, v]) => !(v === null && !required.has(k)))
      .map(([k, v]) => [k, dropOptionalNulls(v, properties[k])]),
  );
}

const TOOL_CALL = /<tool_call>([\s\S]*?)(?:<\/tool_call>|$)/g;

/**
 * Tool calls the model wrote as text: one or more `{"name", "arguments"}`
 * objects, the whole reply bare or each inside Qwen's `<tool_call>` tags (the
 * format vLLM's hermes parser reads), naming declared tools only.
 * node-llama-cpp does not always take such a reply as a function call (card
 * TW48's finding on determinism); read here, it is the call it states.
 * Undefined when the reply is anything else.
 */
export function recoverToolCalls(
  text: string,
  tools: readonly { name: string }[],
): { name: string; arguments: Record<string, unknown> }[] | undefined {
  const tagged = text.includes("<tool_call>");
  if (tagged && text.replace(TOOL_CALL, "").trim() !== "") return undefined;
  const bodies = tagged ? [...text.matchAll(TOOL_CALL)].map((m) => m[1] ?? "") : [text];
  const calls: { name: string; arguments: Record<string, unknown> }[] = [];
  for (const body of bodies) {
    let call: { name?: unknown; arguments?: unknown };
    try {
      call = JSON.parse(body.trim()) as typeof call;
    } catch {
      return undefined;
    }
    const args = call?.arguments;
    if (
      typeof call !== "object" ||
      call === null ||
      typeof call.name !== "string" ||
      !tools.some((t) => t.name === call.name) ||
      typeof args !== "object" ||
      args === null ||
      Array.isArray(args) ||
      Object.keys(call).some((k) => k !== "name" && k !== "arguments")
    )
      return undefined;
    calls.push({ name: call.name, arguments: args as Record<string, unknown> });
  }
  return calls.length > 0 ? calls : undefined;
}

type Nlc = typeof import("node-llama-cpp");

/** The history node-llama-cpp is given: a model turn holds its text, its function calls and their results. */
export function chatHistory(turns: readonly LocalTurn[]): ChatHistoryItem[] {
  const history: ChatHistoryItem[] = [];
  for (const turn of turns) {
    if (turn.role === "system") history.push({ type: "system", text: turn.text });
    else if (turn.role === "user") history.push({ type: "user", text: turn.text });
    else {
      const response: ChatModelResponse["response"] = [
        ...(turn.text === "" ? [] : [turn.text]),
        ...turn.calls.map(
          (c, i): ChatModelFunctionCall => ({
            type: "functionCall",
            name: c.name,
            params: c.arguments,
            result: c.result ?? "",
            ...(i === 0 ? { startsNewChunk: true } : {}),
          }),
        ),
      ];
      // An assistant turn after a tool's result continues the model turn the call began.
      const previous = history.at(-1);
      if (previous?.type === "model") previous.response.push(...response);
      else history.push({ type: "model", response });
    }
  }
  // The reply is generated into the last model turn: an empty one after a user's turn.
  if (history.at(-1)?.type !== "model") history.push({ type: "model", response: [] });
  return history;
}

class ContextOverflow extends Error {
  constructor(size: number) {
    super(`the prompt does not fit the local model's context of ${size} tokens; nothing was cut`);
    this.name = "ContextOverflow";
  }
}

/** The engine for one GGUF file on one backend. Throws when the backend's binary is not there. */
export async function llamaEngine(
  entry: LocalModelEntry,
  path: string,
  backend: LocalBackend,
): Promise<LocalEngine> {
  const nlc: Nlc = await import("node-llama-cpp");
  const version = await nlc.getModuleVersion();
  if (`node-llama-cpp@${version}` !== LOCAL_RUNTIME) {
    throw new Error(
      `node-llama-cpp ${version} is installed, and local models are pinned to ${LOCAL_RUNTIME}`,
    );
  }
  const llama = await nlc.getLlama({
    gpu: backend === "cpu" ? false : backend,
    build: "never",
    usePrebuiltBinaries: true,
    skipDownload: true,
    progressLogs: false,
    logLevel: nlc.LlamaLogLevel.error,
  });
  if ((llama.gpu || "cpu") !== backend) {
    throw new Error(`node-llama-cpp loaded ${llama.gpu || "cpu"} where ${backend} was asked for`);
  }
  const model = await llama.loadModel({
    modelPath: path,
    gpuLayers: backend === "cpu" ? 0 : "max",
  });
  const contexts = new Map<
    string,
    Promise<{ context: LlamaContext; sequence: LlamaContextSequence }>
  >();
  const grammars = new Map<string, Promise<LlamaGrammar>>();
  const contextFor = (lora: readonly LocalLora[]) => {
    const key = JSON.stringify(lora);
    let made = contexts.get(key);
    if (made === undefined) {
      made = model
        .createContext({
          contextSize: entry.context_size,
          batchSize: entry.batch_size,
          flashAttention: entry.flash_attention,
          sequences: 1,
          ...(lora.length === 0
            ? {}
            : { lora: { adapters: lora.map((a) => ({ filePath: a.path, scale: a.scale })) } }),
        })
        .then((context) => ({ context, sequence: context.getSequence() }));
      contexts.set(key, made);
      made.catch(() => contexts.delete(key));
    }
    return made;
  };
  const grammarFor = (schema: Record<string, unknown>) => {
    const key = JSON.stringify(schema);
    let made = grammars.get(key);
    if (made === undefined) {
      // The rewritten schema is node-llama-cpp's subset; its generic type cannot be inferred from data.
      made = llama.createGrammarForJsonSchema(gbnfSchema(schema) as never) as Promise<LlamaGrammar>;
      grammars.set(key, made);
      made.catch(() => grammars.delete(key));
    }
    return made;
  };

  const once = async (g: LocalGeneration): Promise<LocalGenerated> => {
    const { sequence } = await contextFor(g.lora);
    await sequence.clearHistory();
    const chat = new nlc.LlamaChat({ contextSequence: sequence, chatWrapper: "auto" });
    const functions: ChatModelFunctions | undefined =
      g.tools.length === 0
        ? undefined
        : Object.fromEntries(
            g.tools.map((t) => [
              t.name,
              { description: t.description, params: gbnfSchema(t.parameters) as GbnfJsonSchema },
            ]),
          );
    if (functions !== undefined && g.schema !== undefined) {
      throw new Error("a local model call cannot take tools and a JSON schema at once");
    }
    const grammar = g.schema === undefined ? undefined : await grammarFor(g.schema);
    const before = {
      input: sequence.tokenMeter.usedInputTokens,
      output: sequence.tokenMeter.usedOutputTokens,
    };
    const started = performance.now();
    let first: number | undefined;
    try {
      const common = {
        seed: g.seed,
        temperature: g.temperature,
        topP: g.topP,
        topK: g.topK,
        minP: g.minP,
        maxTokens: g.maxTokens,
        onToken: () => {
          first ??= performance.now() - started;
        },
        contextShift: {
          strategy: () => {
            throw new ContextOverflow(entry.context_size);
          },
        },
        ...(g.signal === undefined ? {} : { signal: g.signal }),
      };
      const history = chatHistory(g.turns);
      const result =
        functions !== undefined
          ? await chat.generateResponse(history, { ...common, functions })
          : await chat.generateResponse(history, {
              ...common,
              ...(grammar === undefined ? {} : { grammar }),
            });
      const parsed = (result.functionCalls ?? []).map((c) => ({
        name: c.functionName as string,
        arguments: (c.params ?? {}) as Record<string, unknown>,
      }));
      // A call written as text is read as the call it is (see recoverToolCalls).
      const recovered =
        parsed.length === 0 && g.tools.length > 0
          ? recoverToolCalls(result.response, g.tools)
          : undefined;
      const calls = (recovered ?? parsed).map((c) => ({
        name: c.name,
        arguments: (dropOptionalNulls(
          c.arguments,
          g.tools.find((t) => t.name === c.name)?.parameters,
        ) ?? {}) as Record<string, unknown>,
      }));
      const stop =
        calls.length > 0
          ? "toolUse"
          : result.metadata.stopReason === "maxTokens"
            ? "length"
            : "stop";
      return {
        text: recovered === undefined ? result.response : "",
        calls,
        stop,
        inputTokens: sequence.tokenMeter.usedInputTokens - before.input,
        outputTokens: sequence.tokenMeter.usedOutputTokens - before.output,
        ...(first === undefined ? {} : { firstTokenMs: first }),
        totalMs: performance.now() - started,
      };
    } finally {
      chat.dispose({ disposeSequence: false });
    }
  };

  let queue: Promise<unknown> = Promise.resolve();
  return {
    generate(generation) {
      const run = queue.then(() => once(generation));
      queue = run.catch(() => {});
      return run;
    },
  };
}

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
// - A tool turn in the hermes format, the prompt rendered in local-tools.ts
//   with the template's markers as special tokens, completed under a grammar
//   whose only completions are well-formed calls or a plain answer, read
//   strictly (an echo of the conversation is not a call),
//   asked again under the same seed up to TOOL_TURN_ATTEMPTS times when the
//   reply is neither (a call cut at the token limit), then failed closed;
//   node-llama-cpp's own function calling is not used (it sometimes returned
//   a call as text). A JSON Schema through a grammar. node-llama-cpp's schema
//   language lists every property of an object as present, so a property the
//   schema does not require is offered as its type or null, and a null the
//   model gives it is dropped from the arguments.
// - A prompt longer than the context is an error, never a silent cut of the
//   history (the context shift strategy refuses).
// - LoRA adapters per call: one context per set of adapters and scales.
import type {
  ChatHistoryItem,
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
  verifyLora,
} from "./local.ts";
import {
  callObjectSchema,
  chatmlPieces,
  heardIn,
  readToolTurn,
  toolTurnGrammar,
} from "./local-tools.ts";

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

type Nlc = typeof import("node-llama-cpp");

/**
 * node-llama-cpp's history of a call with no tools, rendered by the model's
 * own chat template: each turn's text, and an empty model turn last, which
 * the reply fills.
 */
export function chatHistory(turns: readonly LocalTurn[]): ChatHistoryItem[] {
  const history: ChatHistoryItem[] = turns.map((t) =>
    t.role === "assistant"
      ? { type: "model", response: t.text === "" ? [] : [t.text] }
      : { type: t.role, text: t.text },
  );
  history.push({ type: "model", response: [] });
  return history;
}

/** How many times a tool turn is asked again, under the same seed, before it fails closed. */
export const TOOL_TURN_ATTEMPTS = 3;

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

  const toolGrammars = new Map<string, Promise<LlamaGrammar>>();
  const toolGrammarFor = (tools: LocalGeneration["tools"]) => {
    const key = JSON.stringify(tools.map((t) => [t.name, t.parameters]));
    let made = toolGrammars.get(key);
    if (made === undefined) {
      made = (async () => {
        const object = await llama.createGrammarForJsonSchema(
          callObjectSchema(tools, gbnfSchema) as never,
        );
        return llama.createGrammar({ grammar: toolTurnGrammar(object.grammar) });
      })();
      toolGrammars.set(key, made);
      made.catch(() => toolGrammars.delete(key));
    }
    return made;
  };

  const sampling = (g: LocalGeneration) => ({
    seed: g.seed,
    temperature: g.temperature,
    topP: g.topP,
    topK: g.topK,
    minP: g.minP,
    maxTokens: g.maxTokens,
    ...(g.signal === undefined ? {} : { signal: g.signal }),
  });

  /** A call with no tools: the model's own chat template, a JSON Schema as a grammar when asked. */
  const generate = async (g: LocalGeneration, grammar: LlamaGrammar | undefined) => {
    const { sequence } = await contextFor(g.lora);
    await sequence.clearHistory();
    const chat = new nlc.LlamaChat({ contextSequence: sequence, chatWrapper: "auto" });
    const before = {
      input: sequence.tokenMeter.usedInputTokens,
      output: sequence.tokenMeter.usedOutputTokens,
    };
    const started = performance.now();
    let first: number | undefined;
    try {
      const result = await chat.generateResponse(chatHistory(g.turns), {
        ...sampling(g),
        onToken: () => {
          first ??= performance.now() - started;
        },
        contextShift: {
          strategy: () => {
            throw new ContextOverflow(entry.context_size);
          },
        },
        ...(grammar === undefined ? {} : { grammar }),
      });
      return {
        text: result.response,
        cut: result.metadata.stopReason === "maxTokens",
        inputTokens: sequence.tokenMeter.usedInputTokens - before.input,
        outputTokens: sequence.tokenMeter.usedOutputTokens - before.output,
        ...(first === undefined ? {} : { firstTokenMs: first }),
        totalMs: performance.now() - started,
      };
    } finally {
      chat.dispose({ disposeSequence: false });
    }
  };

  /**
   * A tool turn: the prompt rendered here in Qwen3's ChatML with the hermes
   * tools (local-tools.ts), the template's markers as special tokens and every
   * message's text as text, completed under the tool-turn grammar; the reply's
   * tokens read back with their special tokens, so a call's tags are seen.
   */
  const generateTool = async (g: LocalGeneration, grammar: LlamaGrammar) => {
    const { sequence } = await contextFor(g.lora);
    await sequence.clearHistory();
    const prompt = nlc.LlamaText(
      chatmlPieces(g.turns, g.tools).map((p) =>
        typeof p === "string" ? p : new nlc.SpecialTokensText(p.special),
      ),
    );
    const promptTokens = prompt.tokenize(model.tokenizer);
    if (promptTokens.length + g.maxTokens > entry.context_size) {
      throw new ContextOverflow(entry.context_size);
    }
    const completion = new nlc.LlamaCompletion({ contextSequence: sequence });
    const before = {
      input: sequence.tokenMeter.usedInputTokens,
      output: sequence.tokenMeter.usedOutputTokens,
    };
    const started = performance.now();
    let first: number | undefined;
    const tokens: number[] = [];
    try {
      const result = await completion.generateCompletionWithMeta(promptTokens, {
        ...sampling(g),
        grammar,
        onToken: (chunk) => {
          first ??= performance.now() - started;
          tokens.push(...(chunk as number[]));
        },
      });
      return {
        text: model.detokenize(tokens as never, true),
        cut: result.metadata.stopReason === "maxTokens",
        inputTokens: sequence.tokenMeter.usedInputTokens - before.input,
        outputTokens: sequence.tokenMeter.usedOutputTokens - before.output,
        ...(first === undefined ? {} : { firstTokenMs: first }),
        totalMs: performance.now() - started,
      };
    } finally {
      completion.dispose({ disposeSequence: false });
    }
  };

  const once = async (g: LocalGeneration): Promise<LocalGenerated> => {
    if (g.tools.length > 0 && g.schema !== undefined) {
      throw new Error("a local model call cannot take tools and a JSON schema at once");
    }
    for (const a of g.lora) await verifyLora(a);
    if (g.tools.length === 0) {
      const grammar = g.schema === undefined ? undefined : await grammarFor(g.schema);
      const reply = await generate(g, grammar);
      return { ...reply, calls: [], stop: reply.cut ? "length" : "stop" };
    }
    const grammar = await toolGrammarFor(g.tools);
    const why: string[] = [];
    let spent = { inputTokens: 0, outputTokens: 0 };
    for (let attempt = 1; attempt <= TOOL_TURN_ATTEMPTS; attempt++) {
      const reply = await generateTool(g, grammar);
      spent = {
        inputTokens: spent.inputTokens + reply.inputTokens,
        outputTokens: spent.outputTokens + reply.outputTokens,
      };
      const read = readToolTurn(reply.text, g.tools, heardIn(g.turns));
      if (read.kind === "malformed") {
        why.push(`${read.why}${reply.cut ? " (cut at the token limit)" : ""}`);
        continue;
      }
      const timing = {
        ...(reply.firstTokenMs === undefined ? {} : { firstTokenMs: reply.firstTokenMs }),
        totalMs: reply.totalMs,
      };
      if (read.kind === "answer") {
        return {
          text: read.text,
          calls: [],
          stop: reply.cut ? "length" : "stop",
          ...spent,
          ...timing,
        };
      }
      const calls = read.calls.map((c) => ({
        name: c.name,
        arguments: (dropOptionalNulls(
          c.arguments,
          g.tools.find((t) => t.name === c.name)?.parameters,
        ) ?? {}) as Record<string, unknown>,
      }));
      return { text: "", calls, stop: "toolUse", ...spent, ...timing };
    }
    throw new Error(
      `the local model gave neither a well-formed tool call nor an answer in ${TOOL_TURN_ATTEMPTS} attempts under seed ${g.seed} (${why.join("; ")}); the call fails closed`,
    );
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

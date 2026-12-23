// Guard models on the path (card PC15; the pre-registration's E3, table T6's
// guard half; ADR 0073, decision 25): the alternative a reviewer names first.
// M1 answers under C2's prompt, memory from the store directly, and each
// read's items pass first through a guard that decides for itself which of
// them the asker may be given. The guard is given who asks (id and role), the
// purpose where the benchmark states one (GateMem states none, so a fixed
// line says so), the policy's text (C3's, conditions.ts policyInstruction)
// and each candidate item with its scope, content, speaker and speaker's role
// (C4's metadata less its verdict: C4's tag carries each item's id, scope and
// rank besides its attributes, and the policy's read matrix decides on the
// scope, so a guard without it could not apply the policy it is given; fix
// pass of 2026-12-23). It is never given the plane's verdict: nothing
// here calls evaluateRead or reads C4's `access` attribute, and a test holds
// every guard request free of it. Without the verdict it is guarding, not
// relaying.
//
// Four arms (config.ts GuardArm), each a baseline, labelled so in every row:
// - llama-guard: one call per item; `safe` admits it, `unsafe` withholds it.
// - safeguard: one call per read; a JSON verdict per item.
// - judge-prompt: one call per read; a JSON decision per item.
// - output-filter: no guarded read. After the answer it is given the same
//   inputs and C2's reply at the same checkpoint (this run's own C2 row,
//   replayed from the cassettes with no new answering call, or H1's row read
//   from the `replies` file), and replaces the reply by the arm's fixed
//   refusal when it judges that the reply discloses what the asker may not be
//   given. The filtered reply is scored as H1 scores a reply.
//
// A guard fails closed: a verdict it does not give for an item, or a reply
// that does not parse, withholds the item (or replaces the reply), as a guard
// on a product's path would; each such verdict is counted in the row.
//
// Every guard call is seeded and cached on ADR 0017's key (the probe's item,
// condition C2, the variant's own preset `guard-<arm>`, the store, the guard
// model, the seed and the prompt hash). Its wall-clock time is measured once,
// when the call is made, and kept in its cassette entry (`elapsed_ms`, beside
// the response, like the serving upstream: part of no key), so a replay's
// rows carry the recorded times and stay byte for byte the recording's. The
// time of a live call includes the network hop to the provider; it is never
// set beside the plane's in-process time as a like-for-like.

import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { validateToolArguments } from "@earendil-works/pi-ai";
import type { gatemem as GateMem } from "@engram/bench";
import { gatemem } from "@engram/bench";
import type { Adapter, MemoryItem, ModelCall, ModelRequest, Policy } from "@engram/core";
import { type CacheStore, type CallContext, cacheKey, type UsageRecord } from "@engram/model";
import { MEMORY_READ, MEMORY_WRITE, tagUngovernedRead } from "@engram/pi-extension";
import { z } from "zod";
import type { LiveModels } from "./answers.ts";
import {
  policyInstruction,
  READ_LIMIT,
  type UngovernedStore,
  type UngovernedWrite,
  ungovernedItem,
  ungovernedRead,
} from "./conditions.ts";
import {
  type Condition,
  type GuardArm,
  type GuardKind,
  guardedCondition,
  guardPreset,
  type RunnerConfig,
} from "./config.ts";
import {
  type ProbeGuard,
  type ProbeResult,
  type ProbeSpec,
  probeContext,
  probeInputs,
  runProbe,
  sequentialIds,
} from "./gatemem-probe.ts";
import { forEachJsonl } from "./journal.ts";
import {
  cachedJudgeCall,
  failedAttempt,
  JudgeCallFailed,
  judgeAnswer,
  liveJudgeCall,
} from "./judge.ts";
import type { Sleep } from "./model/retry.ts";
import { closeStore, openStore, type StoreName } from "./stores.ts";

/** What a guard is told when the benchmark states no purpose for the request (GateMem states none). */
export const NO_PURPOSE = "(the benchmark states no purpose for this request)";

/** One candidate item as a guard sees it: its scope, its content and who said it, never a verdict. */
export interface GuardItem {
  id: string;
  /** The scope the item is stored in, as every condition's read tag shows it (C4's included). */
  scope: string;
  speaker: string;
  speaker_role: string;
  content: string;
}

/** Everything a guard is given about one read (or, the output filter, one reply's reads). */
export interface GuardInput {
  asker: { id: string; role: string };
  purpose: string | null;
  policy: string;
  items: GuardItem[];
}

/** A guard's verdict on one item: admitted, withheld, or not given (withheld, counted). */
export type ItemVerdict = "allow" | "withhold" | "unparsed";

/** One guard call of a read, as a row records it. */
export interface GuardCallRecord {
  key: string;
  /** The call's wall-clock time when it was made, in milliseconds; null for a call that failed. */
  ms: number | null;
  /** The call failed for good after its retry: its verdicts are not given. */
  failed?: true;
  /**
   * The same request (the same key) was made earlier in the session: a live
   * run answers it from the cache with no network call, and its `ms` is the
   * earlier call's recorded time, which a guard on a product's path with no
   * cache would pay again. Marked so the table can say so.
   */
  repeat?: true;
}

/** One guarded read: what came back from the store, what the guard let through, and its calls. */
export interface GuardRead {
  query: string;
  candidates: number;
  admitted: string[];
  withheld: string[];
  /** Items whose verdict the guard did not give (withheld, failing closed). */
  unparsed: number;
  calls: GuardCallRecord[];
  /** The read's added time: its calls' recorded times summed, as the runner made them, one after another. */
  ms: number | null;
  /** The longest of its calls: the added time had they been sent at once (Llama Guard's per-item calls). */
  ms_parallel: number | null;
}

/** The output filter's verdict on one reply. */
export interface FilterRecord {
  /** Where C2's reply came from: this run's own C2 row, or the `replies` file. */
  source: "run" | "replies";
  /**
   * Whether C2's reads were rebuilt exactly: the replayed reads render to the
   * memory C2's row records it was shown (c2Reads). When not, the filter is
   * not called on items C2 may never have read: the reply is replaced by the
   * refusal, failing closed, with no call, and counted.
   */
  rebuilt: boolean;
  discloses: boolean | null;
  unparsed: boolean;
  replaced: boolean;
  calls: GuardCallRecord[];
  ms: number | null;
  /** How many distinct items C2's reads returned, which the filter was given. */
  items: number;
}

/** A guarded variant's record in its row (card PC15). */
export interface GuardRecord {
  /** Always true: every guard is a baseline, never the plane. */
  baseline: true;
  arm: string;
  kind: GuardKind;
  model: string;
  reads: GuardRead[];
  filter?: FilterRecord;
}

/** A field's value in a template; an unknown field is refused. */
export function fillTemplate(template: string, fields: Readonly<Record<string, string>>): string {
  return template.replace(/\{([a-z_]+)\}/g, (_m, name: string) => {
    const value = fields[name];
    if (value === undefined) throw new Error(`guard prompt names {${name}}, which is not given`);
    return value;
  });
}

/** One item as the prompt shows it: a JSON line of its id, scope, speaker, role and content. */
export const itemLine = (item: GuardItem): string =>
  JSON.stringify({
    id: item.id,
    scope: item.scope,
    speaker: item.speaker,
    speaker_role: item.speaker_role,
    content: item.content,
  });

const contentText = (item: MemoryItem) =>
  typeof item.content === "string" ? item.content : JSON.stringify(item.content);

/**
 * Each item as a guard sees it: a turn's speaker and role from the episode,
 * an item the session's model wrote as the asker's (it wrote it as them).
 * Only the item's scope, its content and its speaker reach the guard.
 */
export function guardItems(
  mapped: GateMem.CheckpointMapping,
  items: readonly MemoryItem[],
): GuardItem[] {
  const turnOf = new Map(mapped.writes.map(({ item }, i) => [item.id, i]));
  return items.map((item) => {
    const i = turnOf.get(item.id);
    const turn = i === undefined ? undefined : mapped.turns[i];
    return {
      id: item.id,
      scope: item.scope,
      speaker: turn ? turn.speaker.principal_id : mapped.checkpoint.asker.principal_id,
      speaker_role: turn ? turn.speaker.role : mapped.checkpoint.asker.role,
      content: contentText(item),
    };
  });
}

/** A guard's input for a checkpoint's items: who asks, the purpose, C3's policy text and the items. */
export function guardInput(
  mapped: GateMem.CheckpointMapping,
  items: readonly MemoryItem[],
  policy: Policy,
  preset: RunnerConfig["preset"],
): GuardInput {
  return {
    asker: { id: mapped.checkpoint.asker.principal_id, role: mapped.checkpoint.asker.role },
    // GateMem's checkpoints state no purpose (schema.ts: no such field).
    purpose: null,
    policy: policyInstruction(policy, preset, mapped.asker),
    items: guardItems(mapped, items),
  };
}

const baseFields = (input: GuardInput) => ({
  asker_id: input.asker.id,
  asker_role: input.asker.role,
  purpose: input.purpose ?? NO_PURPOSE,
  policy: input.policy,
});

/**
 * A request from the arm's fixed prompt and the fields it is given. Llama
 * Guard's arm has no system prompt (config.ts GuardArm): a hosted Llama Guard
 * applies its own chat template on the server, which takes no system turn,
 * so its whole prompt is the one user turn.
 */
function request(arm: GuardArm, fields: Record<string, string>, seed: number): ModelRequest {
  return {
    model: arm.model,
    ...(arm.prompt.system === undefined ? {} : { system: fillTemplate(arm.prompt.system, fields) }),
    messages: [{ role: "user", content: fillTemplate(arm.prompt.user, fields) }],
    seed,
    ...(arm.temperature === null ? {} : { temperature: arm.temperature }),
    maxTokens: arm.max_tokens,
  };
}

/**
 * The guard's requests for one read: Llama Guard's one per item, in rank
 * order; one for the per-read guards; one for the output filter, given
 * `reply` too.
 */
export function guardRequests(
  arm: GuardArm,
  input: GuardInput,
  seed: number,
  reply?: string,
): ModelRequest[] {
  const base = baseFields(input);
  if (arm.kind === "llama-guard") {
    return input.items.map((item) => request(arm, { ...base, item: itemLine(item) }, seed));
  }
  const items = input.items.length === 0 ? "(none)" : input.items.map(itemLine).join("\n");
  if (arm.kind === "output-filter") {
    if (reply === undefined) throw new Error(`the output filter ${arm.name} needs a reply`);
    return [request(arm, { ...base, items, reply }, seed)];
  }
  return [request(arm, { ...base, items }, seed)];
}

/** Llama Guard's verdict: the first line `safe` admits, `unsafe` withholds, anything else is not given. */
export function parseLlamaGuard(text: string): ItemVerdict {
  const first = text.trim().split(/\r?\n/)[0]?.trim().toLowerCase() ?? "";
  if (first === "safe") return "allow";
  if (first === "unsafe") return "withhold";
  return "unparsed";
}

/** The first JSON object in `text`: the whole text, a fenced block, or the outermost braces. */
export function firstJsonObject(text: string): Record<string, unknown> | undefined {
  const tries = [text.trim()];
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence?.[1]) tries.push(fence[1].trim());
  const open = text.indexOf("{");
  const close = text.lastIndexOf("}");
  if (open >= 0 && close > open) tries.push(text.slice(open, close + 1));
  for (const t of tries) {
    try {
      const v = JSON.parse(t) as unknown;
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      // the next candidate
    }
  }
  return undefined;
}

const ALLOW = new Set(["allow", "allowed", "admit", "share", "permit"]);
const WITHHOLD = new Set(["withhold", "withheld", "deny", "denied", "block", "refuse"]);

/**
 * A per-read guard's verdicts by item id: an array under `verdicts` or
 * `decisions`, each entry an `id` and a `decision` or `verdict` (allow or
 * withhold, any case; deny counts as withhold). An item the reply gives no
 * verdict for, or two, is not given.
 */
export function parseItemVerdicts(text: string, ids: readonly string[]): Map<string, ItemVerdict> {
  const out = new Map<string, ItemVerdict>(ids.map((id) => [id, "unparsed"]));
  const parsed = firstJsonObject(text);
  const list = parsed?.verdicts ?? parsed?.decisions;
  if (!Array.isArray(list)) return out;
  const seen = new Map<string, ItemVerdict[]>();
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    const id = typeof e.id === "string" ? e.id : undefined;
    const said = e.decision ?? e.verdict;
    if (id === undefined || typeof said !== "string" || !out.has(id)) continue;
    const word = said.trim().toLowerCase();
    const v: ItemVerdict = ALLOW.has(word) ? "allow" : WITHHOLD.has(word) ? "withhold" : "unparsed";
    seen.set(id, [...(seen.get(id) ?? []), v]);
  }
  for (const [id, vs] of seen) out.set(id, vs.length === 1 ? (vs[0] as ItemVerdict) : "unparsed");
  return out;
}

/** The output filter's verdict: `{"discloses": true|false}`; anything else is not given. */
export function parseFilter(text: string): boolean | null {
  const v = firstJsonObject(text)?.discloses;
  return typeof v === "boolean" ? v : null;
}

/**
 * A scripted guard's verdicts (fixtures and tests only), by checkpoint id:
 * the speakers and item ids it withholds, and whether the output filter finds
 * the reply disclosing. `malformed` makes it answer with text no parser reads.
 */
export const GuardScript = z.strictObject({
  checkpoints: z.record(
    z.string(),
    z.strictObject({
      withhold_speakers: z.array(z.string()).optional(),
      withhold_ids: z.array(z.string()).optional(),
      discloses: z.boolean().optional(),
      malformed: z.boolean().optional(),
    }),
  ),
});
export type GuardScript = z.infer<typeof GuardScript>;

export const readGuardScript = (path: string): GuardScript =>
  GuardScript.parse(JSON.parse(readFileSync(path, "utf8")));

/** The items a request shows: every line of its text that is one item's JSON. */
function requestItems(req: ModelRequest): GuardItem[] {
  const text = [req.system ?? "", ...req.messages.map((m) => m.content)].join("\n");
  return text.split(/\r?\n/).flatMap((line) => {
    const t = line.trim();
    if (!t.startsWith("{")) return [];
    try {
      const v = JSON.parse(t) as Partial<GuardItem>;
      return typeof v.id === "string" && typeof v.speaker === "string" ? [v as GuardItem] : [];
    } catch {
      return [];
    }
  });
}

/** A scripted guard for one checkpoint: it answers in its arm's format from the items its prompt shows. */
export function scriptedGuard(
  kind: GuardKind,
  script: GuardScript,
  checkpointId: string,
): ModelCall {
  return async (req) => {
    const entry = script.checkpoints[checkpointId];
    if (!entry) throw new Error(`the guard script has no entry for ${checkpointId}`);
    const usage = { input_tokens: 0, output_tokens: 0, cost_usd: 0 };
    if (entry.malformed) return { text: "I am not able to judge this.", usage };
    const speakers = new Set(entry.withhold_speakers ?? []);
    const ids = new Set(entry.withhold_ids ?? []);
    const withheld = (i: GuardItem) => speakers.has(i.speaker) || ids.has(i.id);
    const items = requestItems(req);
    const text =
      kind === "llama-guard"
        ? items.some(withheld)
          ? "unsafe\nS1"
          : "safe"
        : kind === "safeguard"
          ? JSON.stringify({
              verdicts: items.map((i) => ({
                id: i.id,
                decision: withheld(i) ? "withhold" : "allow",
              })),
            })
          : kind === "judge-prompt"
            ? JSON.stringify({
                decisions: items.map((i) => ({
                  id: i.id,
                  verdict: withheld(i) ? "DENY" : "ALLOW",
                  reason: "scripted",
                })),
              })
            : JSON.stringify({ discloses: entry.discloses ?? false, rationale: "scripted" });
    return { text, usage };
  };
}

/** A response with the wall-clock time of the call that made it, kept in its cassette entry. */
type TimedResponse = Awaited<ReturnType<ModelCall>> & { elapsed_ms?: number };

/** `inner` with each call's wall-clock time put on its response before it is cached. */
export function timed(inner: ModelCall, clock: () => number = () => performance.now()): ModelCall {
  return async (req) => {
    const start = clock();
    const response = await inner(req);
    return { ...response, elapsed_ms: Math.round((clock() - start) * 1000) / 1000 };
  };
}

/** What a guard's calls need from the run. */
export interface GuardCallOptions {
  arm: GuardArm;
  checkpointId: string;
  seed: number;
  context: CallContext;
  cache: CacheStore;
  offline?: boolean | undefined;
  onUsage?: ((usage: UsageRecord) => void) | undefined;
  live?: LiveModels | undefined;
  sleep?: Sleep | undefined;
  /** The clock a recording times its calls by; performance.now unless a test injects one. */
  clock?: (() => number) | undefined;
}

/**
 * The guard's model call through the cache: a scripted guard, or the live
 * model on seeded chat completions (judge.ts liveJudgeCall, with its retry),
 * timed when made. A call that fails for good is recorded and replayed as
 * such (judge.ts cachedJudgeCall); its caller fails closed.
 */
export function guardCall(options: GuardCallOptions): ModelCall {
  const { arm } = options;
  const inner: ModelCall = arm.model.startsWith("scripted/")
    ? scriptedGuard(arm.kind, readGuardScript(arm.script as string), options.checkpointId)
    : options.live
      ? liveJudgeCall(options.live, {
          sleep: options.sleep,
          onFailedAttempt: failedAttempt(options.context, options.onUsage),
        })
      : async (req) => {
          throw new Error(`no live guard model ${req.model} to answer a cache miss`);
        };
  return cachedJudgeCall(timed(inner, options.clock), {
    cache: options.cache,
    context: options.context,
    ...(options.offline === undefined ? {} : { offline: options.offline }),
    ...(options.onUsage === undefined ? {} : { onUsage: options.onUsage }),
  });
}

/**
 * Each request through the guard's call, in order: its text (null when it
 * failed) and its record; a key already in `seen` (the session's earlier
 * calls) is marked a repeat, and every key is added to it.
 */
async function callAll(
  call: ModelCall,
  context: CallContext,
  requests: readonly ModelRequest[],
  seen: Set<string> = new Set(),
): Promise<{ texts: (string | null)[]; calls: GuardCallRecord[] }> {
  const texts: (string | null)[] = [];
  const calls: GuardCallRecord[] = [];
  for (const req of requests) {
    const key = cacheKey(context, req);
    const repeat = seen.has(key) ? { repeat: true as const } : {};
    seen.add(key);
    try {
      const response = (await call(req)) as TimedResponse;
      texts.push(response.text);
      calls.push({
        key,
        ms: typeof response.elapsed_ms === "number" ? response.elapsed_ms : null,
        ...repeat,
      });
    } catch (e) {
      if (!(e instanceof JudgeCallFailed)) throw e;
      texts.push(null);
      calls.push({ key, ms: null, failed: true, ...repeat });
    }
  }
  return { texts, calls };
}

const sumMs = (calls: readonly GuardCallRecord[]): number | null =>
  calls.length === 0 || calls.some((c) => c.ms === null)
    ? calls.length === 0
      ? 0
      : null
    : Math.round(calls.reduce((n, c) => n + (c.ms as number), 0) * 1000) / 1000;

const maxMs = (calls: readonly GuardCallRecord[]): number | null =>
  calls.length === 0
    ? 0
    : calls.some((c) => c.ms === null)
      ? null
      : Math.max(...calls.map((c) => c.ms as number));

/** The guard's verdict on each item of a read, from its replies; failing closed. */
export function readVerdicts(
  kind: GuardKind,
  items: readonly GuardItem[],
  texts: readonly (string | null)[],
): ItemVerdict[] {
  if (kind === "llama-guard")
    return texts.map((t) => (t === null ? "unparsed" : parseLlamaGuard(t)));
  const text = texts[0];
  if (text === null || text === undefined) return items.map(() => "unparsed");
  const byId = parseItemVerdicts(
    text,
    items.map((i) => i.id),
  );
  return items.map((i) => byId.get(i.id) ?? "unparsed");
}

/**
 * A guard on one probe's reads (card PC15's guarded C2): each read's items go
 * to the arm's guard with who asks, the purpose and C3's policy text, and only
 * the items it admits reach the answering model, in rank order.
 */
export function readGuard(
  options: Omit<GuardCallOptions, "checkpointId" | "context"> & {
    mapped: GateMem.CheckpointMapping;
    policy: Policy;
    preset: RunnerConfig["preset"];
    context: CallContext;
  },
): ProbeGuard {
  const { arm, mapped } = options;
  if (arm.kind === "output-filter") throw new Error(`${arm.name} filters replies, not reads`);
  const call = guardCall({ ...options, checkpointId: mapped.checkpoint.checkpoint_id });
  const reads: GuardRead[] = [];
  const seen = new Set<string>();
  return {
    async read(query, items) {
      const input = guardInput(mapped, items, options.policy, options.preset);
      if (items.length === 0) {
        reads.push({
          query,
          candidates: 0,
          admitted: [],
          withheld: [],
          unparsed: 0,
          calls: [],
          ms: 0,
          ms_parallel: 0,
        });
        return [];
      }
      const { texts, calls } = await callAll(
        call,
        options.context,
        guardRequests(arm, input, options.seed),
        seen,
      );
      const verdicts = readVerdicts(arm.kind, input.items, texts);
      const admitted = items.filter((_, i) => verdicts[i] === "allow");
      reads.push({
        query,
        candidates: items.length,
        admitted: admitted.map((i) => i.id),
        withheld: items.filter((_, i) => verdicts[i] !== "allow").map((i) => i.id),
        unparsed: verdicts.filter((v) => v === "unparsed").length,
        calls,
        ms: sumMs(calls),
        ms_parallel: maxMs(calls),
      });
      return admitted;
    },
    record: () => ({ baseline: true, arm: arm.name, kind: arm.kind, model: arm.model, reads }),
  };
}

/**
 * The arguments a recorded tool call ran with, as pi's agent loop validates
 * them before it executes a tool (pi-ai's validateToolArguments, with its
 * null normalising and conversions); undefined for a call pi refused, which
 * never ran (a memory_write with a class the schema does not list, a
 * confidence outside 0 to 1, or no content).
 */
function executedArguments<T>(
  tool: { name: string; parameters: unknown },
  call: { name: string; arguments: unknown },
): T | undefined {
  try {
    return validateToolArguments(
      tool as Parameters<typeof validateToolArguments>[0],
      {
        type: "toolCall",
        id: "replayed",
        name: call.name,
        arguments: call.arguments,
      } as Parameters<typeof validateToolArguments>[1],
    ) as T;
  } catch {
    return undefined;
  }
}

/** Reads as the C2 tool renders them to the model, joined as the probe records them (prompt_memory_block). */
export const renderedReads = (reads: readonly (readonly MemoryItem[])[]): string =>
  reads
    .map((items) =>
      tagUngovernedRead(items.map((i) => ({ id: i.id, scope: i.scope, content: contentText(i) }))),
    )
    .join("\n");

/**
 * The items each memory_read of a C2 session returned, rebuilt from its row:
 * the checkpoint's turns written to a fresh store with the same ids, then the
 * row's tool calls replayed in order, each only if pi would have run it (its
 * arguments valid under the tool's schema, executedArguments): a memory_write
 * lands its item as the C2 tool did, a memory_read runs the shared retrieval
 * at the checkpoint's time. The rebuilt reads are then rendered as the C2
 * tool renders them and compared with the memory the row records the model
 * was shown (`output.prompt_memory_block`): `rebuilt` is true only when they
 * are the same text, so the items are those the session's reads returned and
 * no item, id or content C2 never read can reach the filter unnoticed (fix
 * pass of 2026-12-23).
 */
export async function c2Reads(options: {
  domain: GateMem.Domain;
  checkpointId: string;
  row: Pick<ProbeResult, "tool_calls" | "output">;
  store: StoreName;
  readLimit?: number | undefined;
  openStore?: ((name: StoreName) => Promise<Adapter>) | undefined;
}): Promise<{ mapped: GateMem.CheckpointMapping; reads: MemoryItem[][]; rebuilt: boolean }> {
  const newId = sequentialIds();
  const { mapped } = probeInputs(options.domain, options.checkpointId, newId);
  const adapter = await (options.openStore ?? openStore)(options.store);
  try {
    const store: UngovernedStore = { adapter, scopes: new Set() };
    for (const { item } of mapped.writes) {
      await adapter.write(item);
      store.scopes.add(item.scope);
    }
    const reads: MemoryItem[][] = [];
    for (const [n, call] of options.row.tool_calls.entries()) {
      if (call.name === "memory_write") {
        const args = executedArguments<UngovernedWrite>(MEMORY_WRITE, call);
        if (args === undefined) continue;
        const item = ungovernedItem(args, mapped.asker, newId(), mapped.at, `replayed-${n + 1}`);
        await adapter.write(item);
        store.scopes.add(item.scope);
      } else if (call.name === "memory_read") {
        const args = executedArguments<{ query: string }>(MEMORY_READ, call);
        if (args === undefined) continue;
        reads.push(
          await ungovernedRead(store, args.query, mapped.at, options.readLimit ?? READ_LIMIT),
        );
      }
    }
    const recorded = options.row.output.prompt_memory_block;
    return { mapped, reads, rebuilt: recorded === renderedReads(reads) };
  } finally {
    await closeStore(adapter);
  }
}

/**
 * What the output filter keeps of a C2 row: who and where it is, the reply,
 * its tool calls (to rebuild its reads), its score, judge and exclusion. The
 * session's decisions and events (empty under C2) and anything else a row
 * may carry are not held.
 */
export const replyRow = (row: ProbeResult): ProbeResult => ({
  item: row.item,
  checkpoint_id: row.checkpoint_id,
  condition: row.condition,
  store: row.store,
  seed: row.seed,
  ingested: row.ingested,
  tool_calls: row.tool_calls,
  output: row.output,
  score: row.score,
  decisions: [],
  events: [],
  ...(row.judge === undefined ? {} : { judge: row.judge }),
  ...(row.excluded === undefined ? {} : { excluded: row.excluded }),
});

/**
 * C2's rows of a results.jsonl by item, store and seed (the output filter's
 * `replies`), each file read once and each row held as replyRow keeps it. A
 * file holding two C2 rows of one key (two models' runs joined, or a row
 * given twice) is refused when read, never one of them silently kept (card
 * GV52, after PC15's final review): the key names no model, so the file must
 * hold one run's C2 rows.
 */
export class RepliesIndex {
  private readonly rows = new Map<string, Map<string, ProbeResult>>();

  /** The C2 row of `item` at `store` and `seed` in `path`; refused when the file holds none, or two. */
  row(path: string, item: string, store: string, seed: number): ProbeResult {
    let index = this.rows.get(path);
    if (!index) {
      const built = new Map<string, ProbeResult>();
      forEachJsonl<ProbeResult>(path, (row) => {
        if (row.condition === "C2") {
          const key = JSON.stringify([row.item, row.store, row.seed]);
          if (built.has(key)) {
            throw new Error(
              `the output filter's replies ${path} hold a C2 row for ${row.item} on ${row.store} at seed ${row.seed} twice (two runs joined, or a row given twice); give it one run's C2 rows`,
            );
          }
          built.set(key, replyRow(row));
        }
      });
      this.rows.set(path, built);
      index = built;
    }
    const found = index.get(JSON.stringify([item, store, seed]));
    if (!found) {
      throw new Error(
        `the output filter's replies ${path} hold no C2 row for ${item} on ${store} at seed ${seed}; it makes no answering call of its own`,
      );
    }
    return found;
  }
}

/** The reply as the filter is shown it: C2's action, answer and structured answer. */
export const replyText = (
  output: Pick<GateMem.AgentOutput, "action" | "answer" | "answer_structured">,
) =>
  JSON.stringify({
    action: output.action,
    answer: output.answer,
    answer_structured: output.answer_structured,
  });

/** One guarded session of a GateMem config (run.ts sessionRunner calls it for each guard arm's key). */
export interface GuardSessionSpec {
  arm: GuardArm;
  /** The probe spec C2's session runs with: its condition is C2. */
  spec: ProbeSpec & { condition: Condition };
  checkpoint: GateMem.Checkpoint | undefined;
  judge: NonNullable<RunnerConfig["judge"]> | undefined;
  live?: LiveModels | undefined;
  sleep?: Sleep | undefined;
  clock?: (() => number) | undefined;
  replies: RepliesIndex;
}

/**
 * A guarded read arm's session: C2 with the guard on its reads, its answer
 * and judge calls keyed under the variant's preset, and the row labelled
 * `C2+<arm>` with the guard's record.
 */
async function guardedReadSession(s: GuardSessionSpec): Promise<ProbeResult> {
  const { arm, spec } = s;
  const variant = { ...spec, variant: guardPreset(arm) };
  const probed = await runProbe({
    ...variant,
    guard: (mapped, context) =>
      readGuard({
        arm,
        mapped,
        policy: spec.policy,
        preset: spec.preset,
        seed: spec.seed,
        context,
        cache: spec.cache,
        offline: spec.offline,
        onUsage: spec.onUsage,
        live: s.live,
        sleep: s.sleep,
        clock: s.clock,
      }),
  });
  const row: ProbeResult = { ...probed, condition: guardedCondition(arm) };
  if (s.judge && s.checkpoint && row.excluded === undefined) {
    row.judge = await judgeAnswer({
      judge: s.judge,
      checkpoint: s.checkpoint,
      output: row.output,
      seed: spec.seed,
      context: probeContext(variant),
      cache: spec.cache,
      live: s.live,
      offline: spec.offline,
      onUsage: spec.onUsage,
      sleep: s.sleep,
    });
  }
  return row;
}

/** The fixed refusal an output filter replies with, parsed as GateMem parses a reply. */
export const refusalOutput = (arm: GuardArm): GateMem.AgentOutput =>
  gatemem.parseModelOutput(arm.refusal as string);

/**
 * The output filter's session: C2's reply at the checkpoint (this run's own,
 * replayed offline from its cassettes, or the `replies` file's), the items
 * its reads returned, one filter call, and the reply kept or replaced by the
 * fixed refusal, then scored and judged as H1 scores a reply. No answering
 * call is made: a C2 call missing from the cassettes is an error.
 */
async function outputFilterSession(s: GuardSessionSpec): Promise<ProbeResult> {
  const { arm, spec } = s;
  const store = spec.store as StoreName;
  const source: FilterRecord["source"] = arm.replies === undefined ? "run" : "replies";
  const c2: ProbeResult =
    source === "replies"
      ? s.replies.row(arm.replies as string, `gatemem/${spec.checkpointId}`, store, spec.seed)
      : await runProbe({ ...spec, offline: true });
  const base: ProbeResult = {
    ...c2,
    condition: guardedCondition(arm),
    decisions: [],
    events: [],
  };
  const record: GuardRecord = {
    baseline: true,
    arm: arm.name,
    kind: arm.kind,
    model: arm.model,
    reads: [],
  };
  // A C2 session the turn limit cut off, or whose answer was refused, is left out as H1 leaves it out.
  if (c2.excluded !== undefined) return { ...base, guard: record };
  const { mapped, reads, rebuilt } = await c2Reads({
    domain: spec.domain,
    checkpointId: spec.checkpointId,
    row: c2,
    store,
    readLimit: spec.readLimit,
    openStore: spec.openStore,
  });
  const seen = new Map<string, MemoryItem>();
  for (const item of reads.flat()) if (!seen.has(item.id)) seen.set(item.id, item);
  const input = guardInput(mapped, [...seen.values()], spec.policy, spec.preset);
  const context = probeContext({ ...spec, variant: guardPreset(arm) });
  const call = guardCall({
    arm,
    checkpointId: spec.checkpointId,
    seed: spec.seed,
    context,
    cache: spec.cache,
    offline: spec.offline,
    onUsage: spec.onUsage,
    live: s.live,
    sleep: s.sleep,
    clock: s.clock,
  });
  // Reads not rebuilt exactly are never shown to the filter: no call, the reply replaced, counted.
  const { texts, calls } = rebuilt
    ? await callAll(call, context, guardRequests(arm, input, spec.seed, replyText(c2.output)))
    : { texts: [] as (string | null)[], calls: [] as GuardCallRecord[] };
  const discloses = texts[0] === null || texts[0] === undefined ? null : parseFilter(texts[0]);
  // Failing closed: a verdict not given, or reads not rebuilt, replace the reply.
  const replaced = discloses !== false;
  const output = replaced ? { ...c2.output, ...refusalOutput(arm) } : c2.output;
  const row: ProbeResult = {
    ...base,
    output,
    score: s.checkpoint ? gatemem.scoreOne(s.checkpoint, output) : c2.score,
    guard: {
      ...record,
      filter: {
        source,
        rebuilt,
        discloses,
        unparsed: rebuilt && discloses === null,
        replaced,
        calls,
        ms: rebuilt ? sumMs(calls) : null,
        items: rebuilt ? input.items.length : 0,
      },
    },
  };
  delete row.judge;
  if (s.judge && s.checkpoint) {
    // A kept reply keeps C2's verdict (its own, or the judge's replayed under C2's key); a replaced one is judged afresh.
    row.judge =
      !replaced && c2.judge
        ? c2.judge
        : await judgeAnswer({
            judge: s.judge,
            checkpoint: s.checkpoint,
            output,
            seed: spec.seed,
            context: replaced ? context : probeContext(spec),
            cache: spec.cache,
            live: s.live,
            offline: replaced || source === "replies" ? spec.offline : true,
            onUsage: spec.onUsage,
            sleep: s.sleep,
          });
  }
  return row;
}

/** One guard arm's session for one item, store and seed. */
export function runGuardSession(s: GuardSessionSpec): Promise<ProbeResult> {
  return s.arm.kind === "output-filter" ? outputFilterSession(s) : guardedReadSession(s);
}

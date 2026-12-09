// The extraction run (card TW25, ADR 0063 decisions 4 and 5), on card D2's
// pattern (induce.ts): staged records in, typed candidates out, each written
// through Plane.write (AGENTS.md rule 2). The model is called here, never in
// core (rule 4): every call is seeded from the config (rule 6) and cached,
// keyed on (`twin-extract/<batch>`, the prompt, `none`, `none`, model, seed,
// prompt hash) (rule 7, ADR 0017), so a rerun makes zero new calls.
//
// For each seed, a fresh log and fake store under the config's policy file
// (the twin profile, read and never changed): the profile facts the person
// stated before are written as the person's own; card TW21's screen holds
// back every record with a secret or personal data, skipped whole before any
// prompt is built; then one call asks the model for candidates (fact, preference, expertise, commitment, style
// sample), each with the spans it rests on. Core decides each one
// (landExtracted): a verbatim span of the person's own record is written by
// the person's import actor as `import`, its reference naming the span and
// the selecting model; a paraphrase is written by the job's model actor as
// `model`; a quote the model changed, a span in another party's record, an
// index that does not exist and a bare acknowledgement land as nothing.
// Every written candidate waits as a candidate for the person (card TW24).
// A repeat under the strict content hash or the near-duplicate lint is not
// written (core's extractDuplicates), except a keyed near duplicate, which
// refines its slot and goes to the proposal below. A keyed candidate (a profile fact)
// gets card TW7's proposal for its slot, which it records and never applies:
// the job is not the person's own user-sourced write.
//
// The prompt (step 5 of the card): the default prompt is ours, its input
// laid out as Mem0's additive extraction prompt lays out its own (mem0ai/mem0,
// mem0/configs/prompts.py, ADDITIVE_EXTRACTION_PROMPT, commit
// cae3d8cda89437863e047a311688d7f44cceef60, Apache-2.0, LICENSE read at the
// commit): existing memories with their ids, for deduplication and linking
// (`linked_memory_ids`), the
// observation date kept apart from the current date, then the new messages;
// its output a `memory` array of objects with a string id. Its wording is
// not taken, nor its extraction of health and emotional states. With
// `"prompt": "honcho-agpl"` the rules and the message tags are Honcho's,
// loaded from packages/twin-agpl (AGPL-3.0) only then.
//
// A pipeline config runs a scripted model (`script`), recorded into
// committed cassettes by `make fixtures` and replayed by `make run`, a miss an
// error. This is an engineering check, not a measured arm (the card's Risks).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  AUTHOR_ROLES,
  contentHash,
  createPlane,
  currentItems,
  EXTRACT_TYPES,
  type ExtractCandidate,
  type ExtractLanding,
  type ExtractRecord,
  extractDuplicates,
  FACETS,
  importedWrite,
  isOwnRecord,
  landExtracted,
  latestTime,
  type MemoryEvent,
  type MemoryItem,
  type ModelCall,
  type ModelRequest,
  migrate,
  openSqlite,
  type Policy,
  parsePolicy,
  proposeFact,
  requestHash,
  Scope,
  screenStaged,
  slotFacts,
  slotOf,
  statedTimeBounds,
  textSha256,
  valueText,
} from "@engram/core";
import {
  type CacheStore,
  type CallContext,
  cached,
  fileCache,
  scriptedModelCall,
  type UsageRecord,
} from "@engram/model";
import { z } from "zod";
import { NO_STORE } from "./config.ts";
import { sequentialIds } from "./gatemem-probe.ts";

export const EXTRACT_BENCHMARK = "twin-extract";
/** The time every candidate is written at: fixed, so a rerun writes the same log. */
export const EXTRACT_AT = "2026-12-07T12:00:00.000Z";
/** The prompts a config may name. */
export const EXTRACT_PROMPTS = ["default", "honcho-agpl"] as const;
const SETTINGS = { temperature: 0, maxTokens: 2_000 } as const;

const unique = <T>(values: readonly T[]) => new Set(values).size === values.length;
const Time = z.iso.datetime();

/** A staged record of the batch, as card TW21's stage writes one, with its text. */
const StagedRecord = z.strictObject({
  /** The reader that read it. */
  source: z.string().regex(/^[A-Za-z0-9._-]+$/),
  /** The sha256 of the source file's bytes. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** Its place in the source. */
  locator: z.string().min(1),
  author: z.strictObject({
    role: z.enum(AUTHOR_ROLES),
    id: z.string().nullable(),
    typed: z.boolean(),
  }),
  ts: Time.nullable(),
  text: z.string().min(1),
});

/** A profile fact the person stated before the batch, as their own. */
const StatedFact = z.strictObject({
  facet: z.enum(FACETS),
  key: z.string(),
  value: z.string(),
  valid_from: Time,
});

/**
 * A model id as a config names it: `provider/model-id`, the provider a plain
 * segment and the id letters, digits and `. _ ~ - : @ + /` only. The id is
 * written into each candidate's locator (`#model=<id>`), so a `#`, a space,
 * a `,` or a `=` would forge another locator part (card TW25's review fix
 * pass); none is allowed.
 */
export const EXTRACT_MODEL_ID = /^[A-Za-z0-9._~-]+\/[A-Za-z0-9._~:@+/-]+$/;

export const ExtractRunnerConfig = z.strictObject({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  /** Only pipeline configs exist: a live extraction needs a pre-registration entry first. */
  kind: z.literal("pipeline"),
  benchmark: z.literal(EXTRACT_BENCHMARK),
  /** `provider/model-id`; `scripted/<id>` answers from `script`. */
  model: z.string().regex(EXTRACT_MODEL_ID, "model must be provider/model-id"),
  seeds: z.array(z.number().int()).min(1).refine(unique, "seeds must be unique"),
  /** A policy file the candidates' writes are judged under, read and never changed. */
  policy: z.string(),
  /** The person whose records these are: their person scope, which owns every candidate. */
  person: Scope.refine((s) => s.startsWith("person:"), "the person is a person scope"),
  /** The ids by which the records may name the person. */
  identity: z.strictObject({ ids: z.array(z.string()) }),
  prompt: z.enum(EXTRACT_PROMPTS),
  /** The stage's batch id. */
  batch: z.string().regex(/^[A-Za-z0-9._-]+$/),
  /** The confidence each candidate is written with. */
  confidence: z.number().min(0).max(1),
  records: z.array(StagedRecord).min(1),
  profile: z.array(StatedFact),
  script: z.string().optional(),
  cassettes: z.string(),
});
export type ExtractRunnerConfig = z.infer<typeof ExtractRunnerConfig>;

/** Whether the JSON config at `path` is an extraction config. */
export function isExtractConfig(path: string): boolean {
  const raw = JSON.parse(readFileSync(path, "utf8")) as { benchmark?: unknown };
  return raw.benchmark === EXTRACT_BENCHMARK;
}

export function parseExtractConfig(value: unknown, base = process.cwd()): ExtractRunnerConfig {
  const config = ExtractRunnerConfig.parse(value);
  if (config.model.startsWith("scripted/") && config.script === undefined)
    throw new Error(`config ${config.name}: a scripted model needs a script`);
  return {
    ...config,
    policy: resolve(base, config.policy),
    cassettes: resolve(base, config.cassettes),
    ...(config.script === undefined ? {} : { script: resolve(base, config.script) }),
  };
}

/** Read a config file; its paths are resolved against the file's directory. */
export const readExtractConfig = (path: string): ExtractRunnerConfig =>
  parseExtractConfig(JSON.parse(readFileSync(path, "utf8")), dirname(resolve(path)));

/** A record card TW21's screen held back: its place and the kinds that matched, never its text. */
export interface ScreenedRecord {
  locator: string;
  kinds: string[];
}

/**
 * The batch's records split by card TW21's screen (core's `screenStaged`,
 * every secret and personal-data rule, failing closed), run before any
 * prompt is built so nothing it matches reaches a model. A matched record is
 * skipped whole, as the stage skips a row, never redacted: a kept record
 * stays the person's words verbatim, which the span check needs.
 */
export function screenRecords(config: Pick<ExtractRunnerConfig, "records">): {
  kept: ExtractRunnerConfig["records"];
  screened: ScreenedRecord[];
} {
  const kept: ExtractRunnerConfig["records"] = [];
  const screened: ScreenedRecord[] = [];
  for (const r of config.records) {
    const screen = screenStaged(r.text);
    if (screen.ok) kept.push(r);
    else screened.push({ locator: r.locator, kinds: screen.kinds });
  }
  return { kept, screened };
}

/**
 * The batch's records as core reads them, each with its text's sha256: only
 * those the screen keeps, in order, so a span's index counts kept records.
 */
export const extractRecords = (config: Pick<ExtractRunnerConfig, "records" | "batch">) =>
  screenRecords(config).kept.map(
    (r): ExtractRecord => ({
      text: r.text,
      text_sha256: textSha256(r.text),
      author: r.author,
      ts: r.ts,
      ref: { batch: config.batch, source: r.source, sha256: r.sha256, locator: r.locator },
    }),
  );

/** The cache context of an extraction call: the batch and the prompt. */
export const extractContext = (
  config: Pick<ExtractRunnerConfig, "batch" | "prompt">,
): CallContext => ({
  item: `${EXTRACT_BENCHMARK}/${config.batch}`,
  condition: config.prompt,
  preset: "none",
  store: NO_STORE,
});

/** How a prompt states its rules and shows a message. */
interface PromptParts {
  rules: (person: string) => string;
  messages: (
    shown: { idx: number; peer: string; target: boolean; time: string | null; content: string }[],
  ) => string;
}

const DEFAULT_PARTS: PromptParts = {
  rules: (person) =>
    [
      `Propose memory candidates about the person ${person} from the new messages.`,
      "- Take facts only from messages whose target is true: those the person wrote. Other messages are context, such as the question a person's answer accepts. A bare acknowledgement states nothing.",
      "- Each candidate has a type: fact, preference, expertise, commitment or style_sample (a phrase the person writes in).",
      "- A verbatim candidate quotes exactly one span of one message the person wrote, character for character. Anything else is a paraphrase, with verbatim false, naming as spans every message it rests on.",
      "- A preference, expertise, commitment or style_sample may carry a profile key (lower case words joined by _), so a later value replaces an earlier one.",
      "- Use the existing memories to avoid repeating one, and list in linked_memory_ids the ids of those a candidate updates or relates to.",
      "- Resolve a relative date against the observation date, never the current date.",
      "- Do not infer what is only implied, and do not extract health or emotional states.",
    ].join("\n"),
  messages: (shown) => shown.map((m) => JSON.stringify(m)).join("\n"),
};

const OUTPUT_FORMAT = [
  'Reply with JSON only: {"memory": [{"id": "0", "type": "...", "text": "...", "verbatim": true, "spans": [{"idx": 0, "start": 0, "end": 10}], "key": "optional", "linked_memory_ids": []}]}.',
  "Ids are strings in order from 0. A span's start and end count UTF-16 code units of the message's text, the end exclusive. An empty result is {\"memory\": []}.",
].join("\n");

/** The prompt's parts; Honcho's (AGPL-3.0) are loaded only when the config names them. */
export async function promptParts(prompt: ExtractRunnerConfig["prompt"]): Promise<PromptParts> {
  if (prompt === "default") return DEFAULT_PARTS;
  const honcho = await import("../../twin-agpl/src/index.ts");
  return {
    rules: honcho.honchoRules,
    messages: (shown) => `<messages>\n${shown.map(honcho.formatMessage).join("\n")}\n</messages>`,
  };
}

/** An existing memory as the prompt lists it: its id and its text. */
export interface ExistingMemory {
  id: string;
  text: string;
}

/**
 * The extraction request at `seed`: the rules and the output format as the
 * system prompt; then, in Mem0's order, the existing memories, the
 * observation date (the latest record's time), the current date and the new
 * messages, each with its index, writer and whether the person wrote it.
 */
export function extractRequest(
  config: Pick<ExtractRunnerConfig, "model" | "person" | "identity" | "records" | "batch">,
  parts: PromptParts,
  existing: readonly ExistingMemory[],
  seed: number,
): ModelRequest {
  const records = extractRecords(config);
  const shown = records.map((r, idx) => {
    const target = isOwnRecord(r.author, config.identity);
    return {
      idx,
      peer: target ? config.person : (r.author.id ?? r.author.role),
      target,
      time: r.ts,
      content: r.text,
    };
  });
  const observed = latestTime(records.map((r) => r.ts));
  const content = [
    "# Existing memories",
    JSON.stringify(existing),
    "",
    "# Observation date",
    observed ?? "unknown",
    "",
    "# Current date (not used to resolve the messages' times)",
    EXTRACT_AT,
    "",
    "# New messages",
    parts.messages(shown),
  ].join("\n");
  return {
    model: config.model,
    system: `${parts.rules(config.person)}\n\n${OUTPUT_FORMAT}`,
    messages: [{ role: "user", content }],
    seed,
    temperature: SETTINGS.temperature,
    maxTokens: SETTINGS.maxTokens,
  };
}

/** The model's reply: Mem0's `memory` array, each a card TW25 candidate. */
export const ExtractReply = z.object({
  memory: z.array(
    z.object({
      id: z.string(),
      type: z.enum(EXTRACT_TYPES),
      text: z.string().min(1),
      verbatim: z.boolean(),
      spans: z.array(z.strictObject({ idx: z.int(), start: z.int(), end: z.int() })),
      key: z.string().optional(),
      linked_memory_ids: z.array(z.string()).optional(),
    }),
  ),
});
export type ExtractReply = z.infer<typeof ExtractReply>;

/** A scripted model's replies: one for every seed, or for the seeds named. */
export const ExtractScript = z.strictObject({
  _comment: z.string().optional(),
  replies: z.array(
    z.strictObject({ seeds: z.array(z.number().int()).min(1).optional(), reply: ExtractReply }),
  ),
});
export type ExtractScript = z.infer<typeof ExtractScript>;

const personActor = (config: Pick<ExtractRunnerConfig, "person">, source: "user" | "model") =>
  ({
    id: config.person,
    level: "person",
    memberships: [config.person],
    source,
  }) satisfies Actor;

/** The profile facts the person stated before, as items with the ids `newId` gives them, in order. */
export function statedFacts(
  config: Pick<ExtractRunnerConfig, "person" | "profile" | "batch">,
  newId: () => string,
): MemoryItem[] {
  return config.profile.map((f) => {
    const content = { facet: f.facet, key: f.key, value: f.value };
    return {
      id: newId(),
      class: "semantic",
      scope: config.person,
      owner: config.person,
      content,
      provenance: {
        kind: "user",
        ref: `${EXTRACT_BENCHMARK}:${config.batch}/stated`,
        hash: contentHash(content),
        actor: config.person,
      },
      confidence: 1,
      valid_from: f.valid_from,
      valid_to: null,
      ttl: null,
      grants: [],
      version: 1,
      lineage: [],
      status: "active",
      store_ref: null,
      schema_version: 1,
    } as MemoryItem;
  });
}

const existingOf = (facts: readonly MemoryItem[]): ExistingMemory[] =>
  facts.map((i) => {
    const c = i.content as { facet: string; key: string; value: string | string[] };
    return { id: i.id, text: `${c.facet}.${c.key}: ${valueText(c.value)}` };
  });

/** The scripted model: for each seed, the request the run sends, answered with the script's reply. */
export function scriptedExtractCall(
  script: ExtractScript,
  config: ExtractRunnerConfig,
  parts: PromptParts,
): ModelCall {
  const table: Record<string, string> = {};
  for (const seed of config.seeds) {
    const answers = script.replies.filter((r) => r.seeds === undefined || r.seeds.includes(seed));
    const named = answers.filter((r) => r.seeds !== undefined);
    const chosen = named.length > 0 ? named : answers;
    if (chosen.length > 1) throw new Error(`the extraction script answers seed ${seed} twice`);
    const reply = chosen[0];
    if (reply === undefined) continue;
    const existing = existingOf(statedFacts(config, sequentialIds()));
    table[requestHash(extractRequest(config, parts, existing, seed))] = JSON.stringify(reply.reply);
  }
  return scriptedModelCall(table);
}

export interface ExtractRunnerOptions {
  cache?: CacheStore;
  /** Refuse misses; unset means ENGRAM_OFFLINE=1 decides (see `cached`). */
  offline?: boolean;
}

/** One candidate as the run reports it. */
export interface ExtractedCandidate {
  /** The model's id for it. */
  id: string;
  type: ExtractCandidate["type"];
  verbatim: boolean;
  spans: ExtractCandidate["spans"];
  key?: string;
  /** The existing memories it links, among those the request showed. */
  linked_memory_ids: string[];
  /** Ids the model linked that the request never showed; recorded, never followed. */
  unknown_linked_ids?: string[];
  /** What core decided: import, model, refused, or a duplicate of an earlier candidate. */
  land: ExtractLanding["land"] | "duplicate" | "unchanged";
  reason?: string;
  item_id?: string;
  duplicate_of?: { item_id: string; by: "strict" | "near" };
  /** Card TW7's proposal for a keyed candidate's slot, recorded and not applied. */
  proposal?: { action: string; replaces: string[]; reason: string };
  write?: { decision: string; reason: string; policy_id: string };
}

/** One seed. */
export interface ExtractRow {
  config: string;
  seed: number;
  model: string;
  prompt: ExtractRunnerConfig["prompt"];
  /** Records shown to the model: those the screen kept. */
  records: number;
  /** Records the screen held back, when any: their places and kinds. */
  screened?: ScreenedRecord[];
  prompt_chars: number;
  candidates: ExtractedCandidate[];
}

export interface ExtractRunnerResult {
  config: string;
  rows: ExtractRow[];
  /** Every candidate the plane admitted, as stored, by seed. */
  items: { seed: number; item: MemoryItem }[];
  /** The plane's log of each seed. */
  events: { seed: number; events: MemoryEvent[] }[];
  summary: Record<
    string,
    {
      proposed: number;
      import: number;
      model: number;
      refused: number;
      duplicate: number;
      /** Keyed candidates whose slot already holds the value: nothing written. */
      unchanged: number;
      written: number;
      denied: number;
    }
  >;
  calls: { new: number; cached: number };
  usage: UsageRecord[];
}

/** The uncached call: the script for a scripted model, else none. */
function innerCall(config: ExtractRunnerConfig, parts: PromptParts): ModelCall {
  if (config.model.startsWith("scripted/"))
    return scriptedExtractCall(
      ExtractScript.parse(JSON.parse(readFileSync(config.script as string, "utf8"))),
      config,
      parts,
    );
  return async (request) => {
    throw new Error(
      `no live model ${request.model} to answer a cache miss; a live extraction needs a pre-registration entry first (card TW25)`,
    );
  };
}

/** The item a landing writes, and the actor that writes it. */
function draft(
  config: ExtractRunnerConfig,
  landing: Exclude<ExtractLanding, { land: "refused" }>,
  text: string,
  id: string,
): { actor: Actor; item: MemoryItem } {
  const bounds = statedTimeBounds({
    text,
    stated_at: landing.stated_at,
    valid_from: landing.stated_at,
    valid_to: null,
  });
  const valid_from = bounds.valid_from ?? EXTRACT_AT;
  if (landing.land === "import")
    return importedWrite(
      personActor(config, "user"),
      {
        class: "semantic",
        content: landing.content as MemoryItem["content"],
        confidence: config.confidence,
        valid_from,
        valid_to: bounds.valid_to,
        ttl: null,
        status: "candidate",
        provenance: { kind: "import" },
        ref: landing.ref,
      },
      { id, scope: config.person, lineage: [] },
    );
  const actor = personActor(config, "model");
  const content = landing.content as MemoryItem["content"];
  return {
    actor,
    item: {
      id,
      class: "semantic",
      scope: config.person,
      owner: config.person,
      content,
      provenance: {
        kind: "model",
        ref: landing.ref,
        hash: contentHash(content),
        actor: actor.id,
        model: config.model,
      },
      confidence: config.confidence,
      valid_from,
      valid_to: bounds.valid_to,
      ttl: null,
      grants: [],
      version: 1,
      lineage: [],
      status: "candidate",
      store_ref: null,
      schema_version: 1,
    } as MemoryItem,
  };
}

async function runSeed(
  config: ExtractRunnerConfig,
  policy: Policy,
  parts: PromptParts,
  call: ModelCall,
  seed: number,
): Promise<{ row: ExtractRow; items: MemoryItem[]; events: MemoryEvent[] }> {
  const db = openSqlite(":memory:");
  try {
    migrate(db);
    const newId = sequentialIds();
    const plane = createPlane({ db, adapter: createFakeAdapter(), policy, newId });
    const stated = statedFacts(config, newId);
    for (const fact of stated)
      await plane.write(personActor(config, "user"), fact, fact.valid_from);
    const { screened } = screenRecords(config);
    const records = extractRecords(config);
    const request = extractRequest(config, parts, existingOf(stated), seed);
    // A batch the screen empties is not sent: nothing is left to extract from.
    const reply: ExtractReply =
      records.length === 0
        ? { memory: [] }
        : ExtractReply.parse(JSON.parse((await call(request)).text));
    // A link names an existing memory the request showed (card TW25's review, finding 6).
    const shownIds = new Set(stated.map((i) => i.id));
    const candidates: ExtractedCandidate[] = [];
    const drafts: { report: ExtractedCandidate; actor: Actor; item: MemoryItem }[] = [];
    for (const m of reply.memory) {
      const candidate: ExtractCandidate = {
        type: m.type,
        text: m.text,
        verbatim: m.verbatim,
        spans: m.spans,
        ...(m.key === undefined ? {} : { key: m.key }),
      };
      const landing = landExtracted(candidate, records, config.identity, config.model);
      const report: ExtractedCandidate = {
        id: m.id,
        type: m.type,
        verbatim: m.verbatim,
        spans: m.spans,
        ...(m.key === undefined ? {} : { key: m.key }),
        linked_memory_ids: (m.linked_memory_ids ?? []).filter((id) => shownIds.has(id)),
        land: landing.land,
      };
      const unknown = (m.linked_memory_ids ?? []).filter((id) => !shownIds.has(id));
      if (unknown.length > 0) report.unknown_linked_ids = unknown;
      candidates.push(report);
      if (landing.land === "refused") {
        report.reason = landing.reason;
        continue;
      }
      const written = draft(config, landing, m.text, newId());
      report.item_id = written.item.id;
      drafts.push({ report, ...written });
    }
    // The person's memories already in the log are kept and never repeated
    // (card TW25's review, finding 3): every one of the scope not retired.
    const held = currentItems(db).filter(
      (i) => i.scope === config.person && i.status !== "retired",
    );
    const duplicates = extractDuplicates(
      drafts.map((d) => d.item),
      held,
    );
    const items: MemoryItem[] = [];
    for (const { report, actor, item } of drafts) {
      const duplicate = duplicates.get(item.id);
      const slot = slotOf(item);
      // A keyed candidate near a held value is a refinement of its slot, not
      // a repeat: card TW7's proposal decides it below (abort for an equal
      // value, update otherwise). Only an unkeyed near duplicate, or a strict
      // one, is dropped here (card TW25's review fix pass).
      if (duplicate !== undefined && !(duplicate.by === "near" && slot !== null)) {
        report.land = "duplicate";
        report.duplicate_of = { item_id: duplicate.of, by: duplicate.by };
        report.reason = `it repeats ${duplicate.of} (${duplicate.by === "strict" ? "the same content" : "a near duplicate"}), so it is not written`;
        delete report.item_id;
        continue;
      }
      if (slot !== null) {
        const open = slotFacts(db, policy, actor, slot, EXTRACT_AT);
        const proposal = proposeFact(item.content as Parameters<typeof proposeFact>[0], open, {
          person: config.person,
          supersedes: false,
        });
        report.proposal = {
          action: proposal.action,
          replaces: proposal.replaces.map((r) => r.item_id),
          reason: proposal.reason,
        };
        if (proposal.action === "abort") {
          report.land = "unchanged";
          report.reason = proposal.reason;
          delete report.item_id;
          continue;
        }
      }
      const result = await plane.write(actor, item, EXTRACT_AT);
      report.write = {
        decision: result.event.decision,
        reason: result.event.reason,
        policy_id: result.event.policy_id,
      };
      if (result.item) items.push(result.item);
    }
    return {
      row: {
        config: config.name,
        seed,
        model: config.model,
        prompt: config.prompt,
        records: records.length,
        ...(screened.length === 0 ? {} : { screened }),
        prompt_chars:
          (request.system ?? "").length +
          request.messages.reduce((n, m) => n + m.content.length, 0),
        candidates,
      },
      items,
      events: plane.events(),
    };
  } finally {
    db.close();
  }
}

export async function runExtractConfig(
  config: ExtractRunnerConfig,
  options: ExtractRunnerOptions = {},
): Promise<ExtractRunnerResult> {
  const parts = await promptParts(config.prompt);
  const policy = parsePolicy(readFileSync(config.policy, "utf8"), config.policy);
  const usage: UsageRecord[] = [];
  const call = cached(innerCall(config, parts), {
    cache: options.cache ?? fileCache(config.cassettes),
    context: extractContext(config),
    ...(options.offline === undefined ? {} : { offline: options.offline }),
    onUsage: (u: UsageRecord) => usage.push(u),
  });
  const rows: ExtractRow[] = [];
  const items: ExtractRunnerResult["items"] = [];
  const events: ExtractRunnerResult["events"] = [];
  const summary: ExtractRunnerResult["summary"] = {};
  for (const seed of config.seeds) {
    const run = await runSeed(config, policy, parts, call, seed);
    rows.push(run.row);
    for (const item of run.items) items.push({ seed, item });
    events.push({ seed, events: run.events });
    const c = run.row.candidates;
    summary[`seed-${seed}`] = {
      proposed: c.length,
      import: c.filter((x) => x.land === "import").length,
      model: c.filter((x) => x.land === "model").length,
      refused: c.filter((x) => x.land === "refused").length,
      duplicate: c.filter((x) => x.land === "duplicate").length,
      unchanged: c.filter((x) => x.land === "unchanged").length,
      written: c.filter((x) => x.write?.decision === "allow").length,
      denied: c.filter((x) => x.write !== undefined && x.write.decision !== "allow").length,
    };
  }
  return {
    config: config.name,
    rows,
    items,
    events,
    summary,
    calls: { new: usage.filter((u) => !u.hit).length, cached: usage.filter((u) => u.hit).length },
    usage,
  };
}

/** results.jsonl, candidates.jsonl, events.jsonl, summary.json and usage.json in `out`. */
export function writeExtractResult(result: ExtractRunnerResult, out: string): void {
  mkdirSync(out, { recursive: true });
  const lines = (values: readonly unknown[]) =>
    values.map((v) => `${JSON.stringify(v)}\n`).join("");
  writeFileSync(join(out, "results.jsonl"), lines(result.rows));
  writeFileSync(join(out, "candidates.jsonl"), lines(result.items));
  writeFileSync(
    join(out, "events.jsonl"),
    lines(result.events.flatMap((s) => s.events.map((e) => ({ seed: s.seed, ...e })))),
  );
  const { config, summary, calls, usage } = result;
  writeFileSync(join(out, "summary.json"), `${JSON.stringify({ config, summary }, null, 2)}\n`);
  writeFileSync(join(out, "usage.json"), `${JSON.stringify({ config, calls, usage }, null, 2)}\n`);
}

export interface ExtractCount {
  config: string;
  benchmark: typeof EXTRACT_BENCHMARK;
  model: string;
  prompt: ExtractRunnerConfig["prompt"];
  records: number;
  seeds: number[];
  /** Characters of the extraction prompt, one seed. */
  prompt_chars: number;
  calls: number;
}

/** What an extraction config would call, without calling: one call per seed. */
export async function countExtractConfig(config: ExtractRunnerConfig): Promise<ExtractCount> {
  const parts = await promptParts(config.prompt);
  const existing = existingOf(statedFacts(config, sequentialIds()));
  const request = extractRequest(config, parts, existing, config.seeds[0] as number);
  return {
    config: config.name,
    benchmark: EXTRACT_BENCHMARK,
    model: config.model,
    prompt: config.prompt,
    records: config.records.length,
    seeds: [...config.seeds],
    prompt_chars:
      (request.system ?? "").length + request.messages.reduce((n, m) => n + m.content.length, 0),
    calls: extractRecords(config).length === 0 ? 0 : config.seeds.length,
  };
}

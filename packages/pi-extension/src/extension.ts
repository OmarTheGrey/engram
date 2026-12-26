// The Engram pi extension (card PX1, ADR 0001). It maps pi events and tool
// calls to Plane calls and Plane results to pi results; every decision comes
// from the Plane (AGENTS.md rule 1). Every MemoryEvent the Plane appends for
// this extension is mirrored into the session as a custom entry (customType
// "engram.event", AGENTS.md rule 3) carrying the same event, failures
// included.
//
// Write path (decision D12): the gate decides in tool_call with
// Plane.checkWrite, which commits nothing; a deny is committed there (the
// Plane's deny event) and blocks the call with its reason. An allowed write
// is committed in the tool's execute by Plane.write, from the arguments
// execute receives, so a call that a later handler blocks, or that is
// aborted before it runs, never reaches the store or the log as allowed, and
// two calls sharing a tool call id are two writes with their own results.
// Since Plane.write queues writes per log, a write the check allowed can
// still be denied at the commit; execute then returns the Plane's reason and
// rule as an error result, like a deny in tool_call. Writes carry the
// actor's source `model` (decision D4).
//
// Retention (card E2.4, ADR 0025): Plane.retain sweeps a scope after an
// allowed write to it and, at before_agent_start, each of the session's
// scopes; the write itself runs its budget check in the Plane. Every retire
// and evict event, a manual rule's ask included, is mirrored like any other.
//
// Read path (decision D11): memory_read and before_agent_start's recall go
// through Plane.read; the session stores a placeholder for each, and the
// context handler shows the model only the results this extension produced,
// rebuilt and tagged (tag.ts), withholds every other memory_* result with
// one bypass_blocked event each, and defuses every tag opener in every other
// message. Compaction and branch summaries are built with memory left out
// (finding R7-15), and pi's bug-report summary finds none in the session.
// Card GV35: under the guard option, before_agent_start's recall goes
// through Plane.guard with a deadline instead (recorded as a guard step, so
// memory_simulate and a session replay decide it again); a cut guard shows
// less or nothing, and nothing is read in its place.
//
// No-bypass (ADR 0014, decision D10): store commands are blocked in
// user_bash and in the model's bash and powershell tools, and pi's file
// tools, and any tool with a path argument at any depth, are blocked on paths
// inside a store root; core decides both (packages/core/src/no-bypass.ts, the
// same check the Claude Code hook runs) and each block is a
// Plane.recordBypass event. Shell text is normalised as a shell reads it and checked word by
// word, erring towards blocking; a store name a variable, an alias or a
// script supplies at run time is out of reach of any text check, and so is a
// shell command that reaches a root only through a path it computes.
//
// Card RV5: the files that govern the session (`protect`: the log with its
// -wal and -shm files, pi's settings) are guarded like a store root and
// reported as store `engram`, as the Claude Code hook guards its own
// (RV-SRF-3); and only the four tools this extension registers skip the
// no-bypass checks, so another extension's `memory_*` tool with a path into
// a store root is blocked like any other tool (RV-SRF-4). The exemption is
// by identity, not name: pi keeps the first tool registered under a name, so
// a tool is this extension's own only when the definition pi reports for
// that name carries the schema object this extension registered (review fix
// pass, RV5-1). The sweeps before
// each prompt are core's syncBeforeRead, at this process's clock (RV-SRF-1).
//
// The twin responder (card TW17; ADR 0063, decision 7), only under the
// twinAnswer option, absent by default: two more tools, twin_answer_evidence
// (the evidence of a colleague's ask of this person's twin, by its read id,
// from core's twinAskEvidence, which reads the log and appends nothing) and
// twin_answer (the session's model's prose, decided by core's answerTwin:
// citation check, card TW15's label and stamp, the record). Neither calls a
// model: the session's model composes, the tools check and record. Their
// results are governed as memory results are (tag.ts). With the option on,
// recall before each prompt defaults to off, so the model composing an
// answer is shown the ask's evidence and not the person's other memory. The
// record's events are mirrored into the session like every other; the
// responder's calls are not workload steps (memory_simulate does not replay
// them), as the interview command's writes are not (card TW9).
import { createHash, randomBytes } from "node:crypto";
import { realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ExtensionAPI, ExtensionFactory } from "@earendil-works/pi-coding-agent";
import {
  type Actor,
  type Adapter,
  answerTwin,
  BYPASS_ID,
  type Bypass,
  chainTables,
  shellBypass as coreShellBypass,
  createPlane,
  type Db,
  DbConnectionLostError,
  type DigestKeyring,
  ENGRAM_FILES,
  eventById,
  eventsAfter,
  GUARD_CONNECTION_LOST_ID,
  GUARD_DEADLINE_ID,
  InvalidCallError,
  inLanding,
  type KeyProvider,
  keepChain,
  keepsChain,
  type LogUnavailable,
  lastSeq,
  loadPreset,
  logUnavailable,
  logUnavailableWords,
  type MemoryEvent,
  type MemoryItem,
  type Plane,
  type PlaneDeps,
  type Policy,
  type ReadResult,
  readDigestKeyring,
  readGenesis,
  rolledUpRead,
  STORE_COMMANDS,
  syncBeforeRead,
  toolBypass,
  twinAskEvidence,
  twinAsksAwaitingReview,
  twinUnansweredAsks,
  type Workload,
  type WorkloadStep,
  wholeCall,
} from "@engram/core";
import { cutShortText, twinAnswerPrompt } from "@engram/tag";
import { systemClock, uuidv7 } from "./ids.ts";
import { type CallEntry, ENGRAM_CALL, ENGRAM_EVENT, ENGRAM_POLICY, policyHash } from "./replay.ts";
import {
  defuseMessage,
  ProducedResults,
  RECALL_MESSAGE,
  type RecallDetails,
  recallDetails,
  SUMMARY_NOTICE,
  sessionPlaceholder,
  tagMemoryResults,
  withoutMemory,
} from "./tag.ts";
import {
  MEMORY_EXPLAIN,
  MEMORY_READ,
  MEMORY_SIMULATE,
  MEMORY_WRITE,
  TWIN_ANSWER,
  TWIN_ANSWER_EVIDENCE,
  writeResultText,
} from "./tools.ts";
import { renderTwinAnswer } from "./twin-answer.ts";
import { registerVoiceTools } from "./voice.ts";

export { ENGRAM_EVENT };
/** The rule id of a blocked store command (ADR 0014); the Plane's. */
export const NO_BYPASS_ID = BYPASS_ID;

export interface EngramExtensionOptions {
  /** The Engram log, migrated. */
  db: Db;
  /** The store the plane governs. */
  adapter: Adapter;
  policy: Policy;
  /** Who this session acts as. The extension adds `source: "model"` for the agent's writes. */
  actor: Actor;
  /** UUIDv7 source for event and item ids; defaults to a random one. */
  newId?: () => string;
  /** ISO 8601 UTC time of each decision; defaults to the wall clock. */
  now?: () => string;
  /** Store CLIs blocked in shell commands; defaults to STORE_COMMANDS. */
  storeCommands?: readonly string[];
  /** Directories holding store files (a files adapter's root); file tools are blocked inside them. */
  storeRoots?: readonly string[];
  /**
   * Files and folders that govern the session: the Engram log with its
   * SQLite companions, pi's settings and extensions (card RV5, RV-SRF-3). No
   * tool and no shell command may touch them, and a folder holding one,
   * strictly inside a `protectBelow` folder, is guarded too (`rm -rf .pi`).
   * Each block is a bypass event reporting store `engram`.
   */
  protect?: readonly string[];
  /** The folders a protected file's ancestors are guarded below: the project and the home folder. */
  protectBelow?: readonly string[];
  /**
   * Inject governed recall for each prompt in before_agent_start. Default
   * true, or false when twinAnswer is on (a responder composes from an ask's
   * evidence alone).
   */
  recall?: boolean;
  /**
   * Card GV35: the guard before every model call. With it, the recall before
   * each prompt (before_agent_start) calls Plane.guard with this deadline,
   * cap and purpose instead of Plane.read: its read event's reason ends
   * `; guard`, and the call is recorded as a guard step, so the session
   * replays. A cut guard shows a shorter context, or, its deadline passed
   * before the lock, none, recording nothing, and either is a notice to the
   * person; the extension never reads again without the guard. Absent (every
   * runner config), the session is byte for byte what it was. memory_read
   * stays the model's own read.
   *
   * `retrieval: "index"` builds the plane with the text index (card GV5;
   * engram serve --retrieval index), which Plane.guard alone uses: a prompt
   * then finds items by the words it shares with them, and one with no such
   * word ("why?", "do it", an emoji) finds none. The deadline lowers how many
   * matches the fetch offers; it does not bound the fetch's seeks, one per
   * distinct word of the prompt in each partition the person reads, so a
   * pasted page of thousands of words can run past it (card GV56). Without
   * the index a guard matches as Plane.read does, by the store's own search,
   * and a files store asks for every word of the prompt in the item, which a
   * question in a person's own words seldom meets. Each guard step names it,
   * so the session replays.
   */
  guard?: { deadline_ms: number; k?: number; purpose?: string; retrieval?: "index" };
  /**
   * The monotonic clock in milliseconds the guard's deadline is measured on
   * (PlaneDeps.timer; core reads no clock); performance.now when absent. Set
   * on the plane only under `guard`, so without it nothing changes.
   */
  timer?: () => number;
  /**
   * Card TW17: register the twin responder's tools, twin_answer_evidence and
   * twin_answer (tools.ts), for a session that answers colleagues' asks of
   * its person's twin. Absent (the default) or false: the session's tools,
   * prompts and recall are byte for byte what they were.
   */
  twinAnswer?: boolean;
  /** Wraps the Plane the extension builds; for tests, a fake around the real Plane. */
  wrapPlane?: (plane: Plane) => Plane;
  /**
   * The operator key provider (card OKP, ADR 0051) the pi package's opener
   * loaded: required by a policy with erasure.mode shred, which seals the
   * person scope's content; under another mode it opens what an earlier
   * shred sealed, and the log's digest key when that is held wrapped. Unset,
   * nothing is sealed or opened, as before.
   */
  keyProvider?: KeyProvider;
  /**
   * Card TW19 (ADR 0070): register the voice tools (twin_voice_learn,
   * twin_voice_draft, twin_voice_label; ./voice.ts). Absent by default, so
   * the extension's tool list, and every registered condition's session, is
   * unchanged.
   */
  voice?: boolean;
}

/** What a memory_write result carries in its details. */
export interface WriteDetails {
  event_id: string;
  item_id: string | null;
  status: MemoryItem["status"] | null;
  policy_id: string;
}

const sha256 = (s: string) => `sha256:${createHash("sha256").update(s).digest("hex")}`;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
/**
 * What a tool, a notice or pi is told of an error (card GV21's third review):
 * a log that could not answer in core's words, which say what is known of the
 * act and never the driver's own, which name the database's address; any other
 * error as it is.
 */
class LogAwayError extends Error {
  /** Whether what the call was committing may have landed. */
  readonly doubt: boolean;
  constructor(e: LogUnavailable, changesNothing = false) {
    super(`engram: ${logUnavailableWords(e, { changesNothing })}`);
    this.doubt = e instanceof DbConnectionLostError && e.in_doubt;
  }
}
const told = (e: unknown, changesNothing = false): unknown =>
  logUnavailable(e) ? new LogAwayError(e, changesNothing) : e;
const refusal = (event: MemoryEvent) => `engram: ${event.reason} (${event.policy_id})`;

/** The memory_write arguments as a MemoryItem. Nothing is checked here: the Plane validates. */
function itemFromCall(
  input: Record<string, unknown>,
  ids: { item: string; toolCallId: string },
  actor: Actor,
  at: string,
  model: string | undefined,
): MemoryItem {
  return {
    id: ids.item,
    class: input.class ?? "semantic",
    scope: input.scope,
    owner: actor.id,
    content: input.content,
    // The Plane sets the kind and actor from the actor's source (decision D4).
    provenance: {
      kind: "model",
      ref: `pi:tool_call/${ids.toolCallId}`,
      hash: sha256(JSON.stringify(input)),
      actor: actor.id,
      ...(model ? { model } : {}),
    },
    confidence: input.confidence ?? 0.5,
    valid_from: at,
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as unknown as MemoryItem;
}

const modelOf = (ctx: { model?: { provider: string; id: string } | undefined }) =>
  ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : undefined;

/** A path as the file system names it, for comparing two folders. */
function samePlace(path: string): string {
  let real = resolve(path);
  try {
    real = realpathSync.native(real);
  } catch {
    // a folder that does not exist yet is named as given
  }
  return process.platform === "win32" ? real.toLowerCase() : real;
}

/**
 * The folders a protected path's ancestors are guarded below (review fix
 * pass of PR #59, RV5-4). Core guards a folder holding a protected file only
 * strictly inside one of them; here each protectBelow folder is itself
 * guarded too, by handing core its parent, so `cd ~ && rm .engram/engram.db`
 * is blocked at the `cd`, until core's shell check follows `cd` (card RV7).
 * The session's own cwd is the one exception: a relative path is already
 * read against it, and pi's tools default to it, so guarding it would block
 * every `ls`.
 */
function guardedBelow(below: readonly string[], cwd: string): string[] {
  const here = samePlace(cwd);
  return below.map((b) => (samePlace(b) === here ? b : dirname(resolve(b))));
}

/** Shell tools whose `command` is checked for store names. */
const SHELL_TOOLS = new Set(["bash", "powershell"]);

export function createEngramExtension(options: EngramExtensionOptions): ExtensionFactory {
  const newId = options.newId ?? (() => uuidv7());
  const now = options.now ?? systemClock;
  const storeCommands = options.storeCommands ?? STORE_COMMANDS;
  const storeRoots = options.storeRoots ?? [];
  const protect = options.protect ?? [];
  const protectBelow = options.protectBelow ?? [];
  const { db, adapter } = options;
  // The hash chain (card E1.9, ADR 0038): a log another writer chained is
  // kept on this handle too, with salts from node:crypto, so the agent's
  // writes are chained and the log still verifies. A log with no chain, as
  // a research run's scratch log is, begins none here. Checked when the
  // extension is built and again before every Plane call that may append,
  // so a chain another process begins mid-session is followed from the next
  // call (review of card E1.9, finding 2); two reads, none once the handle
  // keeps the chain. What is left: a chain begun between that check and the
  // append it precedes leaves that one event unchained, and the log verifies
  // FAILED at it. A caller that opens through openWorkspace keeps the chain
  // from the start and has no such window.
  const followChain = () => {
    if (!keepsChain(db) && chainTables(db) && readGenesis(db) !== undefined)
      keepChain(db, { salt: () => randomBytes(32) });
  };
  followChain();
  const actor = options.actor;
  /** The actor of the agent's tool calls: what it writes is model content (decision D4). */
  const agent: Actor = { ...actor, source: "model" };
  // The log's digest key (card E2.16, review finding E2.16-2): followed when
  // the log keeps one, as openWorkspace makes on every surface's log, so the
  // agent's adoptions write and match the same notes; never made here, so a
  // research run's scratch log keeps none. Read again until found.
  let digest: DigestKeyring | undefined;
  // Card GV35: the guard option, its shape checked here (the plane checks its values).
  const guardOption = options.guard;
  if (
    guardOption !== undefined &&
    (guardOption === null ||
      typeof guardOption !== "object" ||
      typeof guardOption.deadline_ms !== "number")
  )
    throw new TypeError("engram: the guard option needs deadline_ms, a time in milliseconds");
  if (guardOption?.retrieval !== undefined && guardOption.retrieval !== "index")
    throw new TypeError("engram: the guard option's retrieval is index, or left out");
  const deps: PlaneDeps = {
    db,
    adapter,
    policy: options.policy,
    newId,
    get digest() {
      digest ??= readDigestKeyring(db, options.keyProvider);
      return digest;
    },
    ...(options.keyProvider ? { keyProvider: options.keyProvider } : {}),
    // Card GV35: the guard's deadline needs the plane's timer; set only under the option.
    ...(guardOption === undefined
      ? {}
      : { timer: options.timer ?? (() => globalThis.performance.now()) }),
    // Plane.guard's match alone (card GV5): Plane.read and every other call are as unset.
    ...(guardOption?.retrieval === "index" ? { retrieval: { pipeline: "index" as const } } : {}),
  };
  const built = createPlane(deps);
  const twinAnswer = options.twinAnswer === true;
  const recall = options.recall ?? !twinAnswer;
  const plane = options.wrapPlane ? options.wrapPlane(built) : built;

  return (pi: ExtensionAPI) => {
    const record = new ProducedResults(
      twinAnswer ? [TWIN_ANSWER_EVIDENCE.name, TWIN_ANSWER.name] : [],
    );
    const mirroredIds = new Set<string>();
    /**
     * The Plane calls this session made, in order: memory_simulate's workload
     * (card E8.9). `agent` makes the tool calls, `member` the sweeps.
     */
    const steps: WorkloadStep[] = [];
    const workload = (): Workload => ({
      id: "session",
      actors: { agent, member: actor },
      steps: [...steps],
    });
    const actorOf = { agent, member: actor } as const;
    /**
     * Records a Plane call before it is made: in memory_simulate's workload,
     * and as an `engram.call` custom entry ahead of the events it appends
     * (card PX2), so the session replays through the plane on its own.
     */
    let policyRecorded = false;
    const policyRef = policyHash(options.policy);
    const recordCall = (step: WorkloadStep) => {
      if (!policyRecorded) {
        pi.appendEntry(ENGRAM_POLICY, options.policy);
        policyRecorded = true;
      }
      steps.push(step);
      const entry: CallEntry = {
        actor: actorOf[step.as as keyof typeof actorOf],
        step,
        policy: { id: options.policy.id, version: options.policy.version, hash: policyRef },
      };
      pi.appendEntry(ENGRAM_CALL, entry);
    };
    const withheldLogged = new Set<string>();

    /**
     * Runs a Plane call and mirrors every event it appended, also when it
     * throws (a store failure appends its event and rethrows). What it reads
     * of the log is the events after the head it saw before the call, a seek
     * of the primary key, so mirroring costs the same however long the log is
     * (card GV35's first review: reading the whole log before and after each
     * call, outside the guard's deadline, made every prompt cost more than
     * the one before).
     *
     * What the mirror meets never replaces what the call answered or threw
     * (card GV21's third review): with the log's database still away after a
     * write, its own error stood in for the one that said the write's commit
     * was in doubt, and for the answer of one that had landed. The events it
     * could not read are mirrored with the next call's.
     */
    let unmirrored: number | undefined;
    async function planeCall<T>(run: () => Promise<T>, changesNothing = false): Promise<T> {
      let before: number;
      try {
        followChain();
        before = unmirrored ?? lastSeq(db);
      } catch (e) {
        throw told(e, changesNothing);
      }
      try {
        return await inLanding(actor.id, run);
      } catch (e) {
        throw told(e, changesNothing);
      } finally {
        let appended: MemoryEvent[] = [];
        try {
          appended = eventsAfter(db, before);
          unmirrored = undefined;
        } catch {
          unmirrored = before;
        }
        for (const event of appended) {
          if (mirroredIds.has(event.id)) continue;
          mirroredIds.add(event.id);
          pi.appendEntry(ENGRAM_EVENT, event);
        }
      }
    }

    const read = async (text: string): Promise<RecallDetails> => {
      const at = now();
      recordCall({ op: "read", as: "agent", at, text });
      const result: ReadResult = await planeCall(() => plane.read(agent, { text, at }), true);
      const { event, filtered, items, explanations } = result;
      return recallDetails(event.id, event.policy_id, filtered, items, explanations);
    };

    /**
     * Card GV35: the recall before a prompt through the guard, under the
     * option. Recorded as a guard step only when it decided, inside the call
     * so the entry precedes its event; a guard whose deadline passed before
     * the lock decided and recorded nothing (ADR 0073, decision 9), so
     * nothing is shown and nothing is read in its place. A guard that threw,
     * its store having failed, leaves its call too, as an unguarded read
     * does; one the plane refused as malformed (InvalidCallError: a cap out
     * of range, a purpose the policy does not list) leaves none, since a
     * replay would refuse it again and fail. A cut by the
     * deadline is told to the person through `notify` (pi's own notice; a
     * mode with no interface drops it): one at the lock leaves no other sign.
     * A fetch the text index ended at its own limit is not: on a large store
     * that is every prompt, and its read event says so.
     */
    const guardRecall = async (
      question: string,
      g: NonNullable<EngramExtensionOptions["guard"]>,
      notify: (text: string) => void,
    ): Promise<RecallDetails | undefined> => {
      // A guard needs a word (Plane.guard); a prompt with none has nothing to guard.
      if (question.trim() === "") return undefined;
      const at = now();
      const asked = {
        ...(g.k === undefined ? {} : { k: g.k }),
        ...(g.purpose === undefined ? {} : { purpose: g.purpose }),
        deadline_ms: g.deadline_ms,
      };
      const step: WorkloadStep = {
        op: "guard",
        as: "agent",
        at,
        question,
        ...asked,
        ...(g.retrieval === undefined ? {} : { retrieval: g.retrieval }),
      };
      const result = await planeCall(async () => {
        try {
          const r = await plane.guard(agent, { question, at, ...asked });
          if (r.event !== null) recordCall(step);
          return r;
        } catch (e) {
          if (!(e instanceof InvalidCallError)) recordCall(step);
          throw e;
        }
      });
      if (result.event === null) {
        notify(
          // Card GV21: a lost connection is no deadline, and may have recorded.
          result.policy_id === GUARD_CONNECTION_LOST_ID
            ? `engram: no memory for this prompt: the connection to the log's database was lost in the middle of the guard (${result.policy_id}); nothing was released`
            : `engram: no memory for this prompt: the guard's ${g.deadline_ms} ms deadline passed before it decided (${result.policy_id}); nothing was read or recorded`,
        );
        return undefined;
      }
      if (result.cut?.rule === GUARD_DEADLINE_ID)
        notify(`engram: this prompt's memory may be incomplete: ${cutShortText(result.cut)}`);
      const { event, filtered, items, explanations } = result;
      return recallDetails(event.id, event.policy_id, filtered, items, explanations);
    };

    const bypass = (b: Bypass) => {
      const at = now();
      recordCall({ op: "bypass", as: "agent", at, bypass: b });
      return planeCall(() => plane.recordBypass(agent, b, at));
    };

    /**
     * Core decides (no-bypass.ts); the extension records what it blocks. Two
     * checks, as the Claude Code hook runs them: the store roots, reported as
     * the store, and the protected files, reported as store `engram`.
     */
    const checks = (cwd: string) => [
      { cwd, roots: storeRoots, stores: storeCommands, rootStore: adapter.name },
      {
        cwd,
        roots: protect,
        stores: storeCommands,
        rootStore: ENGRAM_FILES,
        ancestorsBelow: guardedBelow(protectBelow, cwd),
      },
    ];

    /** The bypass `command` would be when it names a store or reaches a guarded path, else undefined. */
    const shellFound = (command: string, cwd: string, shell?: "powershell") => {
      for (const check of checks(cwd)) {
        // pi's powershell tool reads `\` as a path separator on every platform.
        const found = coreShellBypass(command, { ...check, ...(shell ? { shell } : {}) });
        if (found !== undefined) return found;
      }
      return undefined;
    };

    /** The same when the tool call names a guarded path. */
    const pathFound = (toolName: string, input: Record<string, unknown>, cwd: string) => {
      for (const check of checks(cwd)) {
        const found = toolBypass(toolName, input, check);
        if (found !== undefined) return found;
      }
      return undefined;
    };

    /** A bypass event when `found` finds one: every check of a call under one budget (card GV65). */
    const blockedBy = async (command: string, cwd: string, found: () => Bypass | undefined) => {
      const about = { cwd, roots: [...storeRoots, ...protect] };
      const hit = wholeCall({ command, store: ENGRAM_FILES }, about, found);
      return hit === undefined ? undefined : bypass(hit);
    };

    /**
     * The parameter schema object of each tool this session registered, a
     * copy made here, so no other extension can hold the same object (review
     * fix pass, RV5-1). pi keeps the first tool registered under a name and
     * reports the definition it keeps through getAllTools, its `parameters`
     * the very object registered, so a name is this extension's own only
     * when pi's schema for it is this one.
     */
    const ownSchemas = new Map<string, object>();
    function own<T extends { name: string; parameters: object }>(tool: T): T {
      const parameters = { ...tool.parameters };
      ownSchemas.set(tool.name, parameters);
      return { ...tool, parameters };
    }
    /** Whether the tool pi runs under this name is this extension's own (RV5-1). */
    const isOwnTool = (toolName: string): boolean => {
      const schema = ownSchemas.get(toolName);
      if (schema === undefined) return false;
      return pi.getAllTools().some((t) => t.name === toolName && t.parameters === schema);
    };

    /** Runs a memory tool's body and records the text it produced, or the error it threw. */
    async function produce<D>(
      toolCallId: string,
      toolName: string,
      body: () => Promise<{ text: string; details: D }>,
    ) {
      try {
        const { text, details } = await body();
        record.addText(toolCallId, toolName, actor.id, text, false);
        return { content: [{ type: "text" as const, text }], details };
      } catch (x) {
        // The tools that run here (memory_explain, memory_simulate) change nothing.
        const e = told(x, true);
        record.addText(toolCallId, toolName, actor.id, message(e), true);
        throw e;
      }
    }

    pi.registerTool({
      ...own(MEMORY_WRITE),
      async execute(toolCallId, params, _signal, _onUpdate, ctx) {
        // The committed decision (decision D12): tool_call only checked it.
        // Writes over one log are queued in the Plane, and the policy or the
        // projection may change between the check and the commit, so a write
        // tool_call allowed can be denied here. The deny is reported as
        // tool_call reports one (an error result with the Plane's reason and
        // rule), returned rather than thrown so its details keep the event.
        try {
          const at = now();
          const item = itemFromCall(
            params as Record<string, unknown>,
            { item: newId(), toolCallId },
            actor,
            at,
            modelOf(ctx),
          );
          recordCall({ op: "write", as: "agent", at, item });
          const written = await planeCall(() => plane.write(agent, item, at)).catch(
            (e: unknown) => {
              // Whether it landed is not known: it is never written again blindly.
              throw e instanceof LogAwayError && e.doubt
                ? new Error(
                    `${e.message}. Look for this memory with memory_read first, and write it again only if it is not there`,
                  )
                : e;
            },
          );
          const { event } = written;
          let stored = written.item;
          // Retention after an allowed write (ADR 0025): the write already ran
          // the budget check of its class; the sweep also retires what has
          // expired in the scope. Every retirement is mirrored as an event,
          // and the result reports the item as the sweep left it (P4-1).
          if (stored) {
            const { scope } = stored;
            recordCall({ op: "retain", as: "member", at, scope });
            // The memory is stored by now: a sweep that fails is the person's
            // to know of, never the write's failure (card GV21's third
            // review). The next prompt sweeps again.
            try {
              const swept = await planeCall(() => plane.retain(actor, scope, at));
              if ([...swept.expired, ...swept.evicted].includes(stored.id))
                stored = { ...stored, status: "retired" };
            } catch (e) {
              ctx.ui.notify(
                `engram: memory ${stored.id} is stored; the retention sweep after it did not finish: ${message(e)}`,
                "warning",
              );
            }
          }
          const details: WriteDetails = {
            event_id: event.id,
            item_id: stored?.id ?? null,
            status: stored?.status ?? null,
            policy_id: event.policy_id,
          };
          const text = stored ? writeResultText(stored) : refusal(event);
          record.addText(toolCallId, "memory_write", actor.id, text, !stored);
          return { content: [{ type: "text", text }], details, isError: !stored };
        } catch (e) {
          record.addText(toolCallId, "memory_write", actor.id, message(e), true);
          throw e;
        }
      },
    });

    pi.registerTool({
      ...own(MEMORY_READ),
      async execute(toolCallId, params) {
        try {
          const details = await read(params.query);
          record.addRead(toolCallId, actor.id, details);
          // The session keeps a placeholder; the context handler shows the
          // model the tagged items from the record (review round 2, defect 5).
          return { content: [{ type: "text", text: sessionPlaceholder(details) }], details };
        } catch (e) {
          record.addText(toolCallId, "memory_read", actor.id, message(e), true);
          throw e;
        }
      },
    });

    pi.registerTool({
      ...own(MEMORY_EXPLAIN),
      async execute(toolCallId, params) {
        return produce(toolCallId, "memory_explain", async () => {
          // Only the reader may explain a read (decision D5): another
          // actor's read id is refused by the Plane.
          const explanations = await plane.explain(agent, params.read_id);
          // A rolled-up read (card GV18's second review) says where its rows
          // went, as the MCP tool does; asked only once Plane.explain has
          // refused every read that is not the agent's own.
          const event = eventById(db, params.read_id);
          const rolled = event ? rolledUpRead(db, event) : null;
          const next =
            rolled === null
              ? ""
              : `\nnext: this read was rolled up into rollup ${rolled.rollup} (file ${rolled.file}); its explanations are in that file, which the operator keeps and engram log verify --segment checks`;
          return {
            text: `${JSON.stringify(explanations, null, 2)}${next}`,
            details: {
              read_id: params.read_id,
              explanations,
              ...(rolled === null ? {} : { rolled_up: rolled }),
            },
          };
        });
      },
    });

    pi.registerTool({
      ...own(MEMORY_SIMULATE),
      async execute(toolCallId, params) {
        return produce(toolCallId, "memory_simulate", async () => {
          // A replay on scratch logs and stores (card E8.9): this session's
          // own calls only, so it reveals nothing the session did not see.
          const candidate = params.candidate ? loadPreset(params.candidate) : options.policy;
          const report = await plane.simulate(workload(), candidate);
          return { text: JSON.stringify(report, null, 2), details: report };
        });
      },
    });

    if (twinAnswer) {
      pi.registerTool({
        ...own(TWIN_ANSWER_EVIDENCE),
        async execute(toolCallId, params) {
          try {
            const at = now();
            // A projection of the ask the log holds: no read, no event (core decides who may see it).
            // No read id: the asks waiting for an answer (card TW17's review), ids and times only.
            if (params.read_id === undefined) {
              // Core leaves out an ask whose answer awaits the person's review
              // (card TW18's fix pass); those are listed apart, never to answer.
              const asks = twinUnansweredAsks(deps, agent, at);
              const awaiting = twinAsksAwaitingReview(deps, agent, at);
              const text = [
                `engram: ${asks.length} ask${asks.length === 1 ? "" : "s"} of ${actor.id}'s twin with no answer yet, the newest first`,
                ...asks.map(
                  (a) =>
                    `- read_id ${a.read_id}: ${a.asker} at ${a.at}, ${a.item_count} item${a.item_count === 1 ? "" : "s"} returned`,
                ),
                "The questions were never recorded: answer one only when its colleague sends you the question.",
                ...(awaiting.length === 0
                  ? []
                  : [
                      `Awaiting ${actor.id}'s review, ${awaiting.length}, not to be answered again:`,
                      ...awaiting.map(
                        (a) =>
                          `- read_id ${a.read_id}: ${a.asker} at ${a.at}; its answer is held as ${a.item_id} v${a.version} since ${a.held_at}${a.expires_at === null ? "" : `, expires ${a.expires_at}`}`,
                      ),
                      `Each is given to its asker only once released: ${actor.id} releases, edits or declines it with engram twin held or in the inspector's queue.`,
                    ]),
              ].join("\n");
              record.addText(toolCallId, TWIN_ANSWER_EVIDENCE.name, actor.id, text, false);
              const details: Record<string, unknown> = { asks, awaiting_review: awaiting };
              return { content: [{ type: "text" as const, text }], details };
            }
            const asked = twinAskEvidence(deps, agent, params.read_id, at);
            if (!asked.answered || asked.evidence === null)
              throw new Error(`engram: ${asked.reason}`);
            if (params.question === undefined)
              throw new Error(
                "engram: give the colleague's question with the read id: the twin answers only when addressed, and the question was never recorded",
              );
            const { system, user } = twinAnswerPrompt(asked.evidence, params.question);
            const n = asked.evidence.items.length;
            const placeholder = `twin evidence for ask ${params.read_id}: ${n} item${n === 1 ? "" : "s"}; the Engram extension shows them to the model and keeps their text out of the session`;
            const shown = `engram: ${asked.reason}\n\nThe answer contract:\n${system}\n\n${user}`;
            record.addShown(toolCallId, TWIN_ANSWER_EVIDENCE.name, actor.id, placeholder, shown);
            const details: Record<string, unknown> = {
              read_id: params.read_id,
              outcome: asked.evidence.outcome,
              item_ids: asked.evidence.items.map((i) => i.item_id),
              dropped: asked.dropped,
            };
            return { content: [{ type: "text" as const, text: placeholder }], details };
          } catch (x) {
            const e = told(x, true);
            record.addText(toolCallId, TWIN_ANSWER_EVIDENCE.name, actor.id, message(e), true);
            throw e;
          }
        },
      });

      pi.registerTool({
        ...own(TWIN_ANSWER),
        async execute(toolCallId, params, _signal, _onUpdate, ctx) {
          try {
            const at = now();
            const answered = await planeCall(() =>
              answerTwin(
                deps,
                agent,
                {
                  read_id: params.read_id,
                  reply: {
                    answer: params.answer,
                    ...(params.citations === undefined ? {} : { citations: params.citations }),
                    ...(params.gaps === undefined ? {} : { gaps: params.gaps }),
                    ...(params.conflicts === undefined ? {} : { conflicts: params.conflicts }),
                  },
                  // The session's model wrote the prose; pi names it.
                  model: modelOf(ctx) ?? "unknown",
                  ...(params.check === true ? { check: true } : {}),
                  ...(params.question === undefined ? {} : { question: params.question }),
                  ...(params.supersedes === undefined ? {} : { supersedes: params.supersedes }),
                },
                at,
                renderTwinAnswer,
              ),
            );
            const { answer } = answered;
            const given = answered.released && answer !== null;
            const details = { ...answered };
            if (given || (answered.outcome === "checked" && answer !== null)) {
              // The text carries the person's items: the session keeps a placeholder.
              const placeholder = `twin answer to ask ${params.read_id}: ${answered.outcome}${answered.item_id === null ? "" : `, recorded as ${answered.item_id}`}; the Engram extension shows the text to the model and keeps it out of the session`;
              const shown = `engram: ${answered.message}\n\n${answer?.text ?? ""}`;
              record.addShown(toolCallId, TWIN_ANSWER.name, actor.id, placeholder, shown);
              return { content: [{ type: "text" as const, text: placeholder }], details };
            }
            if (answered.outcome === "held") {
              // Card TW18: a review-first mark held it for the person's review.
              // Nothing is given, and nothing failed: core's message says so.
              const text = `engram: ${answered.message}`;
              record.addText(toolCallId, TWIN_ANSWER.name, actor.id, text, false);
              return { content: [{ type: "text" as const, text }], details };
            }
            const text = `engram: ${answered.message}`;
            record.addText(toolCallId, TWIN_ANSWER.name, actor.id, text, true);
            return { content: [{ type: "text" as const, text }], details, isError: true };
          } catch (e) {
            record.addText(toolCallId, TWIN_ANSWER.name, actor.id, message(e), true);
            throw e;
          }
        },
      });
    }
    // Card TW19: the voice tools, behind the option `voice` (absent by default).
    if (options.voice === true)
      registerVoiceTools(pi, { deps, plane, actor, agent, now, planeCall, modelOf, own });

    pi.on("tool_call", async (event, ctx) => {
      const input = event.input as Record<string, unknown>;
      // Only this extension's own tools are its governed path; a tool another
      // extension registered under one of their names is checked below like
      // any other (RV5-1).
      const own = isOwnTool(event.toolName);
      if (own && event.toolName === "memory_write") {
        const at = now();
        const item = itemFromCall(
          input,
          { item: newId(), toolCallId: event.toolCallId },
          actor,
          at,
          modelOf(ctx),
        );
        const check = await plane.checkWrite(agent, item, at).catch((e: unknown) => {
          throw told(e);
        });
        if (check.decision === "allow") return undefined;
        // A deny is committed here: one deny event, and nothing reaches the store.
        recordCall({ op: "write", as: "agent", at, item });
        const { event: denied } = await planeCall(() => plane.write(agent, item, at));
        const reason = refusal(denied);
        record.addText(event.toolCallId, "memory_write", actor.id, reason, true);
        return { block: true, reason };
      }
      if (own) return undefined;
      const shell = SHELL_TOOLS.has(event.toolName);
      const command = String(input.command ?? "");
      const blocked = await blockedBy(shell && command ? command : event.toolName, ctx.cwd, () => {
        if (!shell) return pathFound(event.toolName, input, ctx.cwd);
        const flavor = event.toolName === "powershell" ? "powershell" : undefined;
        // The command is read as a shell reads it, and is no path of its own.
        const { command: _read, ...others } = input;
        return shellFound(command, ctx.cwd, flavor) ?? pathFound(event.toolName, others, ctx.cwd);
      });
      return blocked ? { block: true, reason: refusal(blocked) } : undefined;
    });

    pi.on("user_bash", async (event) => {
      const { command, cwd } = event;
      const blocked = await blockedBy(command || "a shell command", cwd, () =>
        shellFound(command, cwd),
      );
      if (blocked === undefined) return undefined;
      const output = `${refusal(blocked)}\n`;
      return { result: { output, exitCode: 126, cancelled: false, truncated: false } };
    });

    pi.on("before_agent_start", async (event, ctx) => {
      // Retention for the session's scopes before each prompt (ADR 0025): the
      // plane has no clock, so the surfaces sweep, through core's
      // syncBeforeRead at this process's own clock (card RV5). Each sweep is
      // recorded as a call before it runs; one with nothing to do appends
      // nothing. The session adopts nothing: its calls replay on their own.
      const at = now();
      // Each sweep's events are mirrored right after its call entry (PX2).
      const mirrored = {
        retain: (...args: Parameters<Plane["retain"]>) => planeCall(() => plane.retain(...args)),
      };
      await syncBeforeRead(mirrored, {
        reader: actor,
        now: at,
        sweep: actor.memberships,
        onSweep: (_by, scope) => recordCall({ op: "retain", as: "member", at, scope }),
      });
      if (!recall || event.messageType !== "user") return undefined;
      const details =
        guardOption === undefined
          ? await read(event.prompt)
          : await guardRecall(event.prompt, guardOption, (text) => ctx.ui.notify(text, "warning"));
      if (details === undefined || details.items.length === 0) return undefined;
      record.addRecall(actor.id, details);
      return {
        message: {
          customType: RECALL_MESSAGE,
          content: sessionPlaceholder(details),
          display: false,
          details,
        },
      };
    });

    pi.on("context", async (event) => {
      const { messages, withheld } = tagMemoryResults(event.messages, record, actor.id);
      for (const w of withheld) {
        if (withheldLogged.has(w.key)) continue;
        withheldLogged.add(w.key);
        await bypass({
          command: `${w.toolName} result ${w.toolCallId ?? w.key}`,
          store: adapter.name,
          route: "result",
        });
      }
      return { messages };
    });

    // Summaries are made from the session's messages without the context
    // event, so memory is left out of them (finding R7-15). Pi summarises the
    // arrays it handed the handler; their slots are replaced, never the
    // messages or entries themselves, which belong to the session.
    pi.on("session_before_compact", async (event) => {
      const { preparation } = event;
      for (const list of [preparation.messagesToSummarize, preparation.turnPrefixMessages]) {
        list.splice(0, list.length, ...withoutMemory(list, (name) => record.governs(name)));
      }
      return undefined;
    });

    pi.on("session_before_tree", async (event) => {
      const entries = event.preparation.entriesToSummarize;
      entries.splice(
        0,
        entries.length,
        ...entries.map((e) => {
          if (e.type === "message") {
            const [m] = withoutMemory([e.message], (name) => record.governs(name));
            return m === e.message ? e : { ...e, message: m as typeof e.message };
          }
          if (e.type === "custom_message" && e.customType === RECALL_MESSAGE)
            return { ...e, content: SUMMARY_NOTICE, details: {} };
          // Another extension's message, a summary: forged tags defused (defect 3).
          return defuseMessage(e);
        }),
      );
      return undefined;
    });
  };
}

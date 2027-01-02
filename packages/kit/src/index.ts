// The framework kit (card E8.14): what every adapter for an agent framework
// repeats, so each adapter stays about a page. It holds no policy logic
// (AGENTS.md rule 1) and reaches no store (rule 2): every call is one request
// of the generated client (@engram/sdk), in process over a workspace's app or
// to `engram serve`, and the plane decides.
//
// What it gives an adapter:
//   - an actor fixed at construction, copied and frozen, its source set to
//     `model` whatever it says (ADR 0004, decision D4), as the MCP server
//     fixes its launch actor (packages/mcp/src/server.ts). No method takes an
//     actor, a source, an owner or a provenance kind, so nothing a model
//     writes into a tool call can change who acts;
//   - a mapper from a framework's namespace (`["person", "omar"]`, `["org"]`)
//     to a scope (`person:omar`, `org`) and back: syntax only, whether the
//     actor may use the scope is the plane's decision;
//   - a typed rejection, EngramRejected, carrying the decision's deny event
//     (its reason and policy id), and EngramCallError for a call the plane
//     refused to decide (a malformed actor, time or id: 400) or could not
//     reach;
//   - governed recall rendered in the shared memory tag
//     (@engram/tag, packages/tag: read id, admitting rules, content
//     escaped), the shape the pi extension and the MCP server show a model;
//     given options, through the guard (POST /guard, card GV1), capped at k
//     and, with `candidates`, over the ids a team's own retriever proposes
//     (card GV40: bring your own retriever; the plane admits a subset);
//   - the guard before every model call (card GV35): built with `guard`
//     (a deadline, a cap, a purpose), every recall is a guard with that
//     deadline. A cut guard is a shorter context, or with nothing decided an
//     empty one; the kit never reads again without the guard, on a cut or an
//     error. Without the option every request is what it was, byte for byte;
//   - a write's decision before it is made (`check`, POST /items/check) and a
//     read's explanations (`explain`, POST /explain/{readId}), card GV50's
//     proposal 17.
//
// Like ADR 0022 says of MCP, an adapter governs what passes through its seam,
// not state the framework keeps elsewhere (graph state, checkpointers, chat
// history), and not other tools that write elsewhere.

import type {
  Actor,
  CheckResponse,
  EngramClient,
  ExplainResponse,
  GuardResponse,
  MemoryEvent,
  MemoryItem,
} from "@engram/sdk";
import { type RecallDetails, recallDetails, tagRecall } from "@engram/tag";

/**
 * The memory tag as the kit gives it (card GV31's fix pass). A server under
 * responses.noninterference answers no filtered count, and the registered tag
 * (packages/tag, its bytes pinned as condition C5's) writes the count it is
 * given, so the attribute it would write for an absent one is taken out here;
 * with a count the tag is the registered one, byte for byte.
 */
export function tagShown(details: RecallDetails): string {
  const text = tagRecall(details);
  return details.filtered === undefined ? text.replace(' filtered="undefined"', "") : text;
}

/** The scope levels a namespace may name (packages/core's ScopeLevel). */
export const SCOPE_LEVELS = ["person", "role", "team", "org"] as const;
export type ScopeLevelName = (typeof SCOPE_LEVELS)[number];

/** A namespace that names no scope. */
export class InvalidNamespaceError extends Error {
  readonly namespace: unknown;
  constructor(namespace: unknown) {
    super(
      `engram: namespace ${JSON.stringify(namespace)} names no scope; expected [person|role|team, <id>], ["org"], or a scope such as person:<id> or org`,
    );
    this.name = "InvalidNamespaceError";
    this.namespace = namespace;
  }
}

const SCOPED = new Set<string>(["person", "role", "team"]);
/** An id part: non-empty, no whitespace, no colon (it would read as another scope). */
const PART = /^[^\s:]+$/;

/**
 * The scope a framework's namespace names: `[level, id]` for person, role and
 * team, `["org"]` for org, or a scope string as the plane writes it
 * (`team:platform`, `org`). Anything else is an InvalidNamespaceError, never
 * a guess. Deeper namespaces are refused rather than folded into a scope,
 * since folding would merge what the framework keeps apart.
 */
export function scopeOf(namespace: string | readonly string[]): string {
  if (typeof namespace === "string") {
    if (namespace === "org") return namespace;
    const [level, id, ...rest] = namespace.split(":");
    if (rest.length === 0 && level !== undefined && SCOPED.has(level) && PART.test(id ?? ""))
      return namespace;
    throw new InvalidNamespaceError(namespace);
  }
  if (!Array.isArray(namespace)) throw new InvalidNamespaceError(namespace);
  const [level, id, ...rest] = namespace;
  if (level === "org" && id === undefined) return "org";
  if (rest.length === 0 && level !== undefined && SCOPED.has(level) && PART.test(id ?? ""))
    return `${level}:${id}`;
  throw new InvalidNamespaceError(namespace);
}

/** The namespace of a scope, scopeOf's inverse: `person:omar` is `["person", "omar"]`. */
export function namespaceOf(scope: string): string[] {
  const checked = scopeOf(scope);
  return checked === "org" ? ["org"] : checked.split(":");
}

/** A decision the plane made against the call: a denied write, with its event. */
export class EngramRejected extends Error {
  readonly event: MemoryEvent;
  constructor(event: MemoryEvent) {
    super(`engram: ${event.reason} (${event.policy_id})`);
    this.name = "EngramRejected";
    this.event = event;
  }
  get decision(): MemoryEvent["decision"] {
    return this.event.decision;
  }
  get reason(): string {
    return this.event.reason;
  }
  get policyId(): string {
    return this.event.policy_id;
  }
}

/** A call the plane did not decide: refused before deciding (400), unknown, or failed. */
export class EngramCallError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  readonly card: string | undefined;
  constructor(status: number, message: string, code?: string, card?: string) {
    super(`engram: ${message}`);
    this.name = "EngramCallError";
    this.status = status;
    this.code = code;
    this.card = card;
  }
}

/** Why the kit refused its credential before making any call (card KITSRC). */
export type CredentialRefusal =
  /** The server answers for a credential whose source is not `model`. */
  | "source"
  /** The server answers for a credential of another actor than the kit's. */
  | "actor"
  /** The server does not say whether it answers for a credential: it predates card E8.8. */
  | "unverified";

/**
 * The kit refused to make any call with its client's credential (card
 * KITSRC, ADRs 0047 and 0042, amendments of 2026-12-01): a server that
 * answers for a credential stamps every call with the credential's source
 * and actor, not the kit's, so a key that is not a model-sourced key of the
 * kit's actor would make the framework's writes a person's. No call was
 * made, so it carries no event, unlike EngramRejected.
 */
export class EngramCredentialRefused extends Error {
  readonly refusal: CredentialRefusal;
  /** The credential's source, as GET /viewer named it; undefined when it named none. */
  readonly source: string | undefined;
  /** The credential's actor id, as GET /viewer named it; undefined when it named none. */
  readonly holder: string | undefined;
  /** The kit's actor id. */
  readonly actor: string;
  constructor(refusal: CredentialRefusal, actor: string, source?: string, holder?: string) {
    super(`engram: ${refusalMessage(refusal, actor, source, holder)}`);
    this.name = "EngramCredentialRefused";
    this.refusal = refusal;
    this.source = source;
    this.holder = holder;
    this.actor = actor;
  }
}

const MODEL_KEY =
  "give the kit a model-sourced key of its actor (engram key create --source model) on a server with credentials";

function refusalMessage(
  refusal: CredentialRefusal,
  actor: string,
  source: string | undefined,
  holder: string | undefined,
): string {
  if (refusal === "unverified")
    return `the server's GET /api/v1/viewer does not say whether it answers for a credential (it predates card E8.8), so the kit cannot tell the source its calls would carry; it makes none; upgrade the server`;
  if (refusal === "source")
    return `the client's credential is of ${holder ?? "no actor"} with source ${source ?? "none"}, and the server stamps every call with it (ADR 0042), so the kit's writes would carry source ${source ?? "none"}; every kit call must be made with source model: ${MODEL_KEY}`;
  return `the client's credential is of ${holder ?? "no actor"}, but the kit acts as ${actor}; the server refuses every call made as another actor than its credential's (ADR 0042): ${MODEL_KEY}`;
}

/**
 * The guard before every model call (card GV35): with it, `recall(text)`
 * calls POST /guard instead of POST /read, with this deadline, cap and
 * purpose, and per-call options (candidates, a cap) take the same deadline.
 * A cut recall is a shorter context, or with nothing decided an empty one;
 * the kit never falls back to an unguarded read, on a cut or on an error.
 */
export interface KitGuard {
  /** The time the whole guard may take, in milliseconds (0 to 60,000): POST /guard's deadline_ms. */
  deadline_ms: number;
  /** How many admitted items to return: 1 to 100, the guard's default (10) when absent. */
  k?: number;
  /** One of the policy's purposes.list (card GV10), selecting the actor's clearance for it. */
  purpose?: string;
}

export interface KitOptions {
  /** The client every call goes through (createEngramClient). */
  client: EngramClient;
  /** Who every call is made as. Copied and frozen here; its source becomes `model`. */
  actor: Actor;
  /** The valid_from of each item written, ISO 8601 UTC; events are stamped by the server. */
  now: () => string;
  /** A fresh UUIDv7 for each item written. */
  newId: () => string;
  /**
   * Card GV35: guard every recall (POST /guard with a deadline) instead of
   * reading (POST /read). Absent, every request is what it was.
   */
  guard?: KitGuard;
  /**
   * A monotonic clock in milliseconds, for a guarded recall's `elapsed_ms`
   * (the time the kit waited for the guard's answer); performance.now when
   * absent. Never sent: the server's own stage times stay the operator's.
   */
  clock?: () => number;
}

/** What an adapter asks the kit to remember; only these fields reach the item. */
export interface RememberInput {
  scope: string;
  content: string;
  class?: "semantic" | "episodic";
  confidence?: number;
  /** Where the write came from in the framework, such as `ai-sdk:tool_call/<id>`. */
  ref: string;
}

/**
 * What a guarded recall asks (card GV40): the guard's cap and, from a team's
 * own retriever (a vector database the plane never indexes), the item ids it
 * proposes in its order, at most 200. The plane admits the subset the actor
 * may read, in that order; an id it does not hold and one the actor may not
 * read are dropped alike. Run the retriever inside the organisation's own
 * trust boundary: it has seen items the actor may not read.
 */
export interface RecallOptions {
  /** Item ids an external retriever proposes, in its order (POST /guard's candidates). */
  candidates?: readonly string[];
  /** How many admitted items to return: 1 to 100, default 10 (or the kit's guard's k). */
  k?: number;
  /**
   * The guard's deadline in milliseconds (card GV35); the kit's guard's when
   * absent. With one, the guard may answer an undecided, empty recall.
   */
  deadline_ms?: number;
  /** One of the policy's purposes.list (card GV10); the kit's guard's when absent. */
  purpose?: string;
}

/**
 * Where and why a guard did not run every stage in full (card GV7): POST
 * /guard's cut, with its rule, its stage (lock, fetch or rank, or admission
 * for a guard the server refused unrun, card GV22), the
 * candidates fetched and the admitted ones ranked.
 */
export type GuardCut = NonNullable<GuardResponse["cut"]>;

/**
 * What a guarded recall says of its time (card GV35). The guard's own stage
 * times are not served (card GV1's fix pass), so `elapsed_ms` is the kit's:
 * the wait for the answer on the kit's clock.
 */
export interface GuardTiming {
  /** The deadline sent; null when none was. */
  deadline_ms: number | null;
  /** The time from sending the guard to its answer, on the kit's clock. */
  elapsed_ms: number;
  /** Whether the guard ran every stage in full: false exactly when `cut` is set. */
  complete: boolean;
  /** Where and why it did not, or null. */
  cut: GuardCut | null;
}

/**
 * A guarded recall (POST /guard): the details and tagged text as a read's,
 * and the id of the read event the guard recorded in place of the event,
 * which a guard's answer never carries (ADR 0073, decision 3). A cut at the
 * fetch or the rank is a shorter context, `complete` false.
 */
export interface GuardedRecall extends GuardTiming {
  details: RecallDetails;
  /** The memory tag (tagRecall): what a model may be shown. */
  text: string;
  /** The read event the guard appended; POST /explain/{readId} takes it. */
  decision_id: string;
}

/**
 * A guard whose deadline passed before it took the log's lock (card GV7), or
 * that the server's admission control refused before it ran (card GV22:
 * `cut.stage` is `admission`): nothing was decided or recorded; or whose
 * connection to the log's database was lost (card GV21: the rule
 * CONNECTION_LOST): nothing was released. So there are
 * no details, no decision and nothing to show the model (`text` is empty).
 * Card GV35: the kit never reads again without the guard; the caller goes on
 * with no memory. `undecidedReason(policy_id)` says why in words.
 */
export interface UndecidedRecall extends GuardTiming {
  details: null;
  text: "";
  decision_id: null;
  /** `engram/guard/deadline`, a refusal's `engram/guard/overloaded` or `engram/guard/rate` (card GV22), or `engram/guard/connection-lost` (card GV21). */
  policy_id: string;
}

/** What a guard with a deadline answers: a decided recall, or an undecided one. */
export type DeadlineRecall = GuardedRecall | UndecidedRecall;

/**
 * A read's explanations (POST /explain/{readId}, card GV50's proposal 17):
 * the application's audit record. Its `counts` are those the read event's
 * reason records as its reader is shown them, or null; like a Recall's
 * event, they are the application's and never shown to a model.
 */
export type Explained = ExplainResponse;

/** The decision a write would get now (POST /items/check): nothing stored, no event. */
export type CheckedWrite = CheckResponse;

/** A governed recall: the read's details, its tagged text for the model, and its event. */
export interface Recall {
  details: RecallDetails;
  /** The memory tag (tagRecall): what a model may be shown. */
  text: string;
  /** The audit record; its reason counts items out of reach, so it is kept from the model. */
  event: MemoryEvent;
}

export interface VisibleScope {
  scope: string;
  via: "membership" | "grant";
}

/**
 * The kit. `Plain` is what `recall(text)` answers: a read (Recall) for a kit
 * built without `guard`, a guarded recall with a deadline (DeadlineRecall)
 * for one built with it (card GV35). `Guarded` is what `recall(text,
 * options)` answers when the options name no deadline: a decided recall,
 * unless the kit's guard brings its deadline.
 */
export interface EngramKit<Plain = Recall, Guarded = GuardedRecall> {
  /** The actor every call is made as: fixed at construction, frozen, source `model`. */
  readonly actor: Readonly<Actor>;
  /** The kit's guard option (card GV35), or undefined: what `recall(text)` sends. */
  readonly guard: Readonly<KitGuard> | undefined;
  /**
   * Makes the credential check now (GET /viewer), which the first call
   * otherwise waits for (card GV59e2): an application that asks it as it
   * starts has its first model call wait for one request and not two. It
   * rejects as that call would, and asks nothing once it has passed.
   */
  ready(): Promise<void>;
  /** Writes one item through the write gate; EngramRejected when the plane does not store it. */
  remember(input: RememberInput): Promise<MemoryItem>;
  /**
   * The decision `remember` would get for the same input now (POST
   * /items/check, card GV50's proposal 17): nothing stored, no event.
   */
  check(input: RememberInput): Promise<CheckedWrite>;
  /**
   * Reads through the plane's read filter (POST /read), or, on a kit built
   * with `guard` (card GV35), through the guard with its deadline (POST
   * /guard): never both, and never a read after a cut guard.
   */
  recall(text: string): Promise<Plain>;
  /**
   * Reads through the guard (POST /guard): the first k admitted items for
   * the text, or, with `candidates` (card GV40), the subset of a team's own
   * retriever's ids the actor may read, in the retriever's order. The kit's
   * guard option supplies what the options leave out.
   */
  recall(text: string, options: RecallOptions & { deadline_ms?: undefined }): Promise<Guarded>;
  recall(text: string, options: RecallOptions): Promise<DeadlineRecall>;
  /**
   * A read's explanations, for the actor who made it (POST
   * /explain/{readId}); a read's event id or a guard's decision id.
   * Another actor's read is EngramCallError 404, as an id no read holds.
   */
  explain(readId: string): Promise<Explained>;
  /** Reads one item by its id (POST /read/{itemId}): null when the actor may not read it. */
  get(itemId: string): Promise<{ item: MemoryItem | null; event: MemoryEvent }>;
  /** The scopes the actor can see (POST /scopes). */
  scopes(): Promise<{ scopes: VisibleScope[]; event: MemoryEvent }>;
}

/** A kit built with `guard` (card GV35): every recall is a guard with its deadline. */
export type GuardedKit = EngramKit<DeadlineRecall, DeadlineRecall>;

/** The failure of a client call, as EngramCallError. */
function callError(answer: { error?: unknown; response: Response }): EngramCallError {
  const body = (answer.error as { error?: { message?: string; code?: string; card?: string } })
    ?.error;
  return new EngramCallError(
    answer.response.status,
    body?.message ?? `the plane answered ${answer.response.status}`,
    body?.code,
    body?.card,
  );
}

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function sha256(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return `sha256:${hex(digest)}`;
}

/** The actor as the kit holds it: a deep copy, frozen, source `model`. */
function fixActor(actor: Actor): Readonly<Actor> {
  const copy = structuredClone(actor) as Actor;
  return Object.freeze({
    ...copy,
    memberships: Object.freeze([...copy.memberships]) as string[],
    source: "model" as const,
  });
}

/** The rule of a guard whose database connection was lost (card GV21): what it decided, if anything, is not known, so it says released. */
export const CONNECTION_LOST = "engram/guard/connection-lost";

/** Why a guard answered with no decision, by the rule it names (core's GUARD_* ids). */
const UNDECIDED: Readonly<Record<string, string>> = {
  "engram/guard/rate":
    "this actor is past its rate of guards on the server, or its share of the server's queue; ask again in a moment",
  "engram/guard/overloaded":
    "the server is at capacity, its queue of guards full or this one's wait past its bound; ask again in a moment",
  "engram/guard/deadline": "its deadline passed before the log's lock was taken",
  [CONNECTION_LOST]: "the connection to the log's database was lost; ask again",
};

/** Why a guard answered with no decision, in words, by the rule its answer names (cards GV22 and GV35). */
export function undecidedReason(policyId: string): string {
  return UNDECIDED[policyId] ?? "the server refused it";
}

/**
 * Whether the kit may call through its client (card KITSRC), from the server's
 * answer to GET /viewer, read as `engram mcp --server`'s modelSourced reads it
 * (packages/cli/src/mcp.ts, card E8.8): a server that answers for a credential
 * (`credential` true) must name a model-sourced credential of the kit's actor;
 * one under the loopback waiver or in process (`credential` false) believes
 * the source the kit sends, which is model. It fails closed: any other
 * `credential`, such as a server from before E8.8 that leaves it out, or a
 * 2xx whose body is null or empty (review finding KITSRC-2), is refused. A
 * refusal is EngramCredentialRefused; a failed request (not 2xx) is the
 * client's error or EngramCallError.
 */
async function checkCredential(client: EngramClient, actor: Readonly<Actor>): Promise<void> {
  const answer = await client.GET("/api/v1/viewer");
  if (!answer.response.ok) throw callError(answer);
  // The generated client does not validate answers: only an explicit false is the waiver.
  const body = answer.data as { credential?: unknown; viewer?: Actor | null } | null | undefined;
  const credential = body?.credential;
  if (credential === false) return;
  if (credential !== true) throw new EngramCredentialRefused("unverified", actor.id);
  const viewer = body?.viewer;
  if (viewer?.source !== "model")
    throw new EngramCredentialRefused("source", actor.id, viewer?.source, viewer?.id);
  if (viewer.id !== actor.id)
    throw new EngramCredentialRefused("actor", actor.id, viewer.source, viewer.id);
}

/** The kit's guard option, checked for shape (the plane checks the values) and frozen. */
function fixGuard(guard: KitGuard | undefined): Readonly<KitGuard> | undefined {
  if (guard === undefined) return undefined;
  if (guard === null || typeof guard !== "object" || typeof guard.deadline_ms !== "number")
    throw new TypeError(
      "engram: the kit's guard option needs deadline_ms, a time in milliseconds (card GV35)",
    );
  return Object.freeze({
    deadline_ms: guard.deadline_ms,
    ...(guard.k === undefined ? {} : { k: guard.k }),
    ...(guard.purpose === undefined ? {} : { purpose: guard.purpose }),
  });
}

/** The clock a guarded recall's elapsed_ms is read on: the given one, else performance.now. */
const monotonic = (): number => globalThis.performance.now();

export function createKit(options: KitOptions & { guard: KitGuard }): GuardedKit;
export function createKit(options: KitOptions & { guard?: undefined }): EngramKit;
export function createKit(
  options: KitOptions,
): EngramKit<Recall | DeadlineRecall, GuardedRecall | DeadlineRecall>;
export function createKit(
  options: KitOptions,
): EngramKit<Recall | DeadlineRecall, GuardedRecall | DeadlineRecall> {
  const { client, now, newId } = options;
  const actor = fixActor(options.actor);
  const kitGuard = fixGuard(options.guard);
  const clock = options.clock ?? monotonic;
  /** A fresh, mutable copy per request, so nothing downstream can reach the frozen one. */
  const caller = (): Actor => structuredClone(actor) as Actor;
  /**
   * The credential check, made once, at the first call, which awaits it
   * (card KITSRC): createKit makes no request. A pass and a refusal are kept
   * for the kit's life; a request that failed is forgotten, so the next call
   * asks again.
   */
  let checked: Promise<void> | undefined;
  /** Whether it passed: a recall then sends its request at once, in the turn it is asked. */
  let passed = false;
  const ready = (): Promise<void> => {
    if (checked === undefined) {
      const pending = checkCredential(client, actor);
      checked = pending;
      pending.then(
        () => {
          passed = true;
        },
        (e: unknown) => {
          if (!(e instanceof EngramCredentialRefused) && checked === pending) checked = undefined;
        },
      );
    }
    return checked;
  };

  /**
   * A guard (POST /guard): card GV40's cap and candidates, card GV35's
   * deadline and purpose, each from the call's options, else the kit's guard.
   */
  async function guarded(text: string, options: RecallOptions): Promise<DeadlineRecall> {
    const k = options.k ?? kitGuard?.k;
    const deadline = options.deadline_ms ?? kitGuard?.deadline_ms;
    const purpose = options.purpose ?? kitGuard?.purpose;
    const sent = clock();
    const answer = await client.POST("/api/v1/guard", {
      body: {
        actor: caller(),
        question: text,
        ...(k === undefined ? {} : { k }),
        ...(deadline === undefined ? {} : { deadline_ms: deadline }),
        ...(purpose === undefined ? {} : { purpose }),
        ...(options.candidates === undefined ? {} : { candidates: [...options.candidates] }),
      },
    });
    const elapsed = clock() - sent;
    // Card GV35: a guard that failed is an error, never a read in its place.
    if (answer.data === undefined) throw callError(answer);
    const g = answer.data;
    const timing: GuardTiming = {
      deadline_ms: deadline ?? null,
      elapsed_ms: elapsed,
      complete: g.complete,
      cut: g.cut,
    };
    if (g.decision_id === null) {
      // No decision: the deadline passed before the log's lock was taken (card
      // GV7), a server's admission control refused the guard (card GV22), or the
      // connection to the log's database was lost (card GV21). A
      // caller that sent no deadline has not said it takes an empty recall, so
      // it is thrown as what it was, never a silent empty recall.
      if (deadline === undefined)
        throw new EngramCallError(
          answer.response.status,
          `the guard ${g.policy_id === CONNECTION_LOST ? "released" : "decided"} nothing: ${undecidedReason(g.policy_id)}`,
          g.policy_id,
        );
      // Card GV35: its deadline passed before the lock, or the server refused
      // it unrun (card GV22, plan rule 4: a refused guard is an empty context
      // with its reason, in policy_id and cut); nothing decided, nothing to
      // show, and no read in its place.
      return { ...timing, details: null, text: "", decision_id: null, policy_id: g.policy_id };
    }
    const details = recallDetails(
      g.decision_id,
      g.policy_id,
      g.filtered,
      g.items as never,
      g.explanations as never,
    );
    return { ...timing, details, text: tagShown(details), decision_id: g.decision_id };
  }

  /** A read (POST /read), or with options or the kit's guard a guard (POST /guard, cards GV40 and GV35). */
  async function recall(
    text: string,
    options?: RecallOptions,
  ): Promise<Recall | GuardedRecall | DeadlineRecall> {
    if (!passed) await ready();
    if (options !== undefined || kitGuard !== undefined) return guarded(text, options ?? {});
    const answer = await client.POST("/api/v1/read", { body: { actor: caller(), text } });
    if (answer.data === undefined) throw callError(answer);
    const r = answer.data;
    const details = recallDetails(
      r.event.id,
      r.event.policy_id,
      r.filtered,
      r.items as never,
      r.explanations as never,
    );
    return { details, text: tagShown(details), event: r.event };
  }

  /** The item `remember` writes and `check` asks about, built from the named fields only. */
  async function itemOf(input: RememberInput): Promise<Record<string, unknown>> {
    const at = now();
    // The plane sets provenance from the actor's source.
    return {
      id: newId(),
      class: input.class ?? "semantic",
      scope: input.scope,
      owner: actor.id,
      content: input.content,
      provenance: {
        kind: "model",
        ref: input.ref,
        hash: await sha256(JSON.stringify({ scope: input.scope, content: input.content })),
        actor: actor.id,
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
    };
  }

  return {
    actor,
    guard: kitGuard,
    ready,
    recall: recall as EngramKit<Recall | DeadlineRecall, GuardedRecall | DeadlineRecall>["recall"],
    async remember(input) {
      await ready();
      const item = await itemOf(input);
      const answer = await client.POST("/api/v1/items", {
        body: { actor: caller(), item: item as never },
      });
      if (answer.data === undefined) throw callError(answer);
      const { item: stored, event } = answer.data;
      if (stored === null) throw new EngramRejected(event);
      return stored;
    },
    async check(input) {
      await ready();
      const item = await itemOf(input);
      const answer = await client.POST("/api/v1/items/check", {
        body: { actor: caller(), item: item as never },
      });
      if (answer.data === undefined) throw callError(answer);
      return answer.data;
    },
    async explain(readId) {
      await ready();
      const answer = await client.POST("/api/v1/explain/{readId}", {
        params: { path: { readId } },
        body: { actor: caller() },
      });
      if (answer.data === undefined) throw callError(answer);
      return answer.data;
    },
    async get(itemId) {
      await ready();
      const answer = await client.POST("/api/v1/read/{itemId}", {
        params: { path: { itemId } },
        body: { actor: caller() },
      });
      if (answer.data === undefined) throw callError(answer);
      return { item: answer.data.items[0] ?? null, event: answer.data.event };
    },
    async scopes() {
      await ready();
      const answer = await client.POST("/api/v1/scopes", { body: { actor: caller() } });
      if (answer.data === undefined) throw callError(answer);
      return { scopes: answer.data.scopes, event: answer.data.event };
    },
  };
}

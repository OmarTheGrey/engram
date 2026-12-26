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
//     (card GV40: bring your own retriever; the plane admits a subset).
//
// Like ADR 0022 says of MCP, an adapter governs what passes through its seam,
// not state the framework keeps elsewhere (graph state, checkpointers, chat
// history), and not other tools that write elsewhere.

import type { Actor, EngramClient, MemoryEvent, MemoryItem } from "@engram/sdk";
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

export interface KitOptions {
  /** The client every call goes through (createEngramClient). */
  client: EngramClient;
  /** Who every call is made as. Copied and frozen here; its source becomes `model`. */
  actor: Actor;
  /** The valid_from of each item written, ISO 8601 UTC; events are stamped by the server. */
  now: () => string;
  /** A fresh UUIDv7 for each item written. */
  newId: () => string;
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
  /** How many admitted items to return: 1 to 100, default 10. */
  k?: number;
}

/**
 * A guarded recall (POST /guard): the details and tagged text as a read's,
 * and the id of the read event the guard recorded in place of the event,
 * which a guard's answer never carries (ADR 0073, decision 3).
 */
export interface GuardedRecall {
  details: RecallDetails;
  /** The memory tag (tagRecall): what a model may be shown. */
  text: string;
  /** The read event the guard appended; POST /explain/{readId} takes it. */
  decision_id: string;
}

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

export interface EngramKit {
  /** The actor every call is made as: fixed at construction, frozen, source `model`. */
  readonly actor: Readonly<Actor>;
  /** Writes one item through the write gate; EngramRejected when the plane does not store it. */
  remember(input: RememberInput): Promise<MemoryItem>;
  /** Reads through the plane's read filter (POST /read). */
  recall(text: string): Promise<Recall>;
  /**
   * Reads through the guard (POST /guard): the first k admitted items for
   * the text, or, with `candidates` (card GV40), the subset of a team's own
   * retriever's ids the actor may read, in the retriever's order.
   */
  recall(text: string, options: RecallOptions): Promise<GuardedRecall>;
  /** Reads one item by its id (POST /read/{itemId}): null when the actor may not read it. */
  get(itemId: string): Promise<{ item: MemoryItem | null; event: MemoryEvent }>;
  /** The scopes the actor can see (POST /scopes). */
  scopes(): Promise<{ scopes: VisibleScope[]; event: MemoryEvent }>;
}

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

/** Why a guard answered with no decision, by the rule it names (core's GUARD_* ids). */
const UNDECIDED: Readonly<Record<string, string>> = {
  "engram/guard/rate":
    "this actor is past its rate of guards on the server, or its share of the server's queue; ask again in a moment",
  "engram/guard/overloaded":
    "the server is at capacity, its queue of guards full or this one's wait past its bound; ask again in a moment",
  "engram/guard/deadline": "its deadline passed before the log's lock was taken",
};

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

export function createKit(options: KitOptions): EngramKit {
  const { client, now, newId } = options;
  const actor = fixActor(options.actor);
  /** A fresh, mutable copy per request, so nothing downstream can reach the frozen one. */
  const caller = (): Actor => structuredClone(actor) as Actor;
  /**
   * The credential check, made once, at the first call, which awaits it
   * (card KITSRC): createKit makes no request. A pass and a refusal are kept
   * for the kit's life; a request that failed is forgotten, so the next call
   * asks again.
   */
  let checked: Promise<void> | undefined;
  const ready = (): Promise<void> => {
    if (checked === undefined) {
      const pending = checkCredential(client, actor);
      checked = pending;
      pending.catch((e: unknown) => {
        if (!(e instanceof EngramCredentialRefused) && checked === pending) checked = undefined;
      });
    }
    return checked;
  };

  /** A read (POST /read), or with options a guard (POST /guard, card GV40). */
  function recall(text: string): Promise<Recall>;
  function recall(text: string, options: RecallOptions): Promise<GuardedRecall>;
  async function recall(text: string, options?: RecallOptions): Promise<Recall | GuardedRecall> {
    await ready();
    if (options !== undefined) {
      const guarded = await client.POST("/api/v1/guard", {
        body: {
          actor: caller(),
          question: text,
          ...(options.k === undefined ? {} : { k: options.k }),
          ...(options.candidates === undefined ? {} : { candidates: [...options.candidates] }),
        },
      });
      if (guarded.data === undefined) throw callError(guarded);
      const g = guarded.data;
      // No decision, so never a silent empty recall: a server's admission
      // control refused the guard (card GV22), or its deadline passed before
      // the log's lock was taken (card GV7; the kit sends none until card GV35).
      if (g.decision_id === null)
        throw new EngramCallError(
          guarded.response.status,
          `the guard decided nothing: ${UNDECIDED[g.policy_id] ?? "the server refused it"}`,
          g.policy_id,
        );
      const details = recallDetails(
        g.decision_id,
        g.policy_id,
        g.filtered,
        g.items as never,
        g.explanations as never,
      );
      return { details, text: tagShown(details), decision_id: g.decision_id };
    }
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

  return {
    actor,
    recall,
    async remember(input) {
      await ready();
      const at = now();
      // Built from the named fields only; the plane sets provenance from the actor's source.
      const item: Record<string, unknown> = {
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
      const answer = await client.POST("/api/v1/items", {
        body: { actor: caller(), item: item as never },
      });
      if (answer.data === undefined) throw callError(answer);
      const { item: stored, event } = answer.data;
      if (stored === null) throw new EngramRejected(event);
      return stored;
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

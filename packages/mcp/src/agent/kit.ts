// The agent profile's kit (card E8.18, ADR XXXX): what every agent-profile
// tool shares. A tool is data (its definition, annotations, toolset and a
// minimal valid call) plus one `run` that makes one or a few calls of the
// generated client and shapes the answer; the plane decides everything, so
// nothing here holds a policy `if` (AGENTS.md rule 1). The outcome of every
// error is one of a fixed set, each with its `next:` line (decision 7), so an
// agent always knows what to do after a refusal.
import type { Actor, WorkloadStep } from "@engram/core";
import type { EngramClient } from "@engram/sdk";
import type { TSchema } from "typebox";

/** Who a tool acts as: the content actor (source model), the authority actor, or no actor. */
export type ActorRole = "content" | "authority" | "none";

/** MCP's tool annotations, every one set on every agent-profile tool (decision 5). */
export interface Annotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: false;
}

/** What a tool's run is given: the session's actors, clients and recorder. */
export interface ToolContext {
  /** The launch principal with source model: every write of content is made as it. */
  content: Actor;
  /**
   * The launch principal with source user under delegated authority, else the
   * content actor: every governance act is made as it, and the plane decides.
   */
  authority: Actor;
  /** Whether governance acts are made with source user (`--authority delegated`). */
  delegated: boolean;
  /** The client of the content actor's calls. */
  client: EngramClient;
  /** The client of the authority actor's calls (over --server, its own credential). */
  authorityClient: EngramClient;
  /** Runs `fn` so the events it appends are attested as a delegated act (ADR XXXX). */
  asAuthority<T>(fn: () => Promise<T>): Promise<T>;
  /** The valid_from of each item written. */
  now: () => string;
  /** A fresh id for each item written. */
  newId: () => string;
  /** The MCP request's id, for a written item's default provenance ref. */
  requestId: string;
  /** Records one Plane call for memory_simulate. */
  record(step: WorkloadStep): void;
  /** The tool names this session lists. */
  listed(): readonly string[];
}

/** A tool's answer: text for every client, structured content for those that read it. */
export interface ToolResult {
  text: string;
  structured?: Record<string, unknown>;
  isError?: boolean;
}

/** One agent-profile tool. Card E8.20 supplies more of these from the CLI (`extraTools`). */
export interface AgentTool {
  name: string;
  title: string;
  /** What it does, when to use it, what it returns, what its refusals mean; short. */
  description: string;
  /** Its parameters as JSON Schema (TypeBox); no actor, source or provenance kind. */
  parameters: TSchema;
  annotations: Annotations;
  /** The toolset `--toolsets` names it by; `core` is always listed. */
  toolset: string;
  /** Who it acts as; recorded in the ADR's table. */
  acts: ActorRole;
  /** A minimal valid call, shown with an invalid-arguments refusal. */
  example: Record<string, unknown>;
  /**
   * For an irreversible act: the plan in words for these arguments, or
   * undefined when this call is not irreversible. A plan makes the call two
   * calls, the second carrying the confirm token the first returned.
   */
  confirm?: (args: Record<string, unknown>) => string | undefined;
  /** Presents a replay (ADR 0046): refused when the launch actor is self-asserted over HTTP. */
  replay?: true;
  run(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult>;
}

/** The outcomes an agent-profile error can have, each with one fixed `next:` line (decision 7). */
export type Outcome =
  | "deny"
  | "hold"
  | "unknown"
  | "invalid"
  | "failure"
  | "not_implemented"
  | "confirm";

/** The `next:` line of each outcome; `{example}` and `{card}` are filled in. */
export const NEXT: Readonly<Record<Outcome, string>> = {
  deny: "next: the plane's decision is final for this session; do not retry it in another scope, wording or tool to get around the rule; tell the user the reason; memory_check shows what a write would get before you make it.",
  hold: "next: the item is a candidate held for a person's review; carry on without relying on it; memory_approvals lists it.",
  unknown:
    "next: the id is unknown to you or names something you may not see, answered alike by design; take ids from memory_read, memory_events or a listing tool, and do not guess others.",
  invalid: "next: fix the arguments as the schema says; a minimal valid call: {example}",
  failure:
    "next: the plane could not complete the call; retry once, and if it fails again tell the user what failed.",
  not_implemented: "next: not implemented yet (card {card}); carry on without it.",
  confirm:
    "next: call the tool again without confirm for a fresh plan and token, then confirm that plan.",
};

/** An error result: what happened, then the outcome's `next:` line. */
export function errorResult(
  outcome: Outcome,
  what: string,
  fill: { example?: Record<string, unknown>; card?: string } = {},
  structured?: Record<string, unknown>,
): ToolResult {
  const next = NEXT[outcome]
    .replace("{example}", JSON.stringify(fill.example ?? {}))
    .replace("{card}", fill.card ?? "unknown");
  return {
    text: `${what}\n${next}`,
    structured: { outcome, ...(structured ?? {}) },
    isError: true,
  };
}

/** A refusal in the c7 profile's words: the plane's reason and rule. */
export const refusal = (event: { reason: string; policy_id: string }) =>
  `engram: ${event.reason} (${event.policy_id})`;

/** A client call's answer, as the generated client returns it. */
export interface Answer {
  data?: unknown;
  error?: unknown;
  response: Response;
}

/** The failure of a client call (no data), as an outcome: 404 unknown, 400 invalid, 501 not built. */
export function failed(tool: AgentTool, answer: Answer): ToolResult {
  const body = (answer.error as { error?: { message?: string; card?: string } } | undefined)?.error;
  const status = answer.response.status;
  const message = `${tool.name}: ${body?.message ?? `the plane answered ${status}`}`;
  if (status === 404) return errorResult("unknown", message);
  if (status === 400) return errorResult("invalid", message, { example: tool.example });
  if (status === 501)
    return errorResult("not_implemented", message, body?.card ? { card: body.card } : {});
  if (status === 403) return errorResult("deny", message);
  return errorResult("failure", message);
}

/** An answer that carries a gate's decision: allow is done, deny is final, ask is held. */
export function decided(
  event: { decision: string; reason: string; policy_id: string },
  done: () => ToolResult,
  structured?: Record<string, unknown>,
): ToolResult {
  if (event.decision === "allow") return done();
  return errorResult(event.decision === "ask" ? "hold" : "deny", refusal(event), {}, structured);
}

/** Pretty JSON, as the c7 profile prints an answer. */
export const json = (value: unknown) => JSON.stringify(value, null, 2);

/** A plain answer: its JSON as text and as structured content. */
export function answered(value: Record<string, unknown>): ToolResult {
  return { text: json(value), structured: value };
}

/**
 * `value` with every item's content withheld (decision 6): an object with an
 * `id`, a `scope` and a `content` loses `content` and gains
 * `content_withheld: true`, and a procedure entry's `skill_md` is withheld
 * the same way. Recalled content reaches a model only inside the memory tag
 * (memory_read, memory_get), so no audit answer hands a model content
 * outside it, and no answer says more than the route gave the same actor.
 */
export function withheld(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withheld);
  if (value === null || typeof value !== "object") return value;
  const o = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const item = typeof o.id === "string" && typeof o.scope === "string" && "content" in o;
  for (const [k, v] of Object.entries(o)) {
    if (item && k === "content") {
      out.content_withheld = true;
      continue;
    }
    if (k === "skill_md" && typeof v === "string") {
      out.skill_md_withheld = true;
      continue;
    }
    out[k] = withheld(v);
  }
  return out;
}

/** How long a confirm token stays valid: five minutes. */
export const CONFIRM_TTL_MS = 5 * 60_000;

/** One session's confirm tokens: each bound to one tool, its exact arguments, and a deadline. */
export class ConfirmTokens {
  private readonly held = new Map<string, { tool: string; args: string; until: number }>();
  private readonly token: () => string;
  private readonly clock: () => number;
  private readonly ttlMs: number;
  constructor(token: () => string, clock: () => number, ttlMs = CONFIRM_TTL_MS) {
    this.token = token;
    this.clock = clock;
    this.ttlMs = ttlMs;
  }

  /** A new token for `tool` on `args`. */
  issue(tool: string, args: Record<string, unknown>): { token: string; expiresInS: number } {
    const token = this.token();
    this.held.set(token, { tool, args: canonical(args), until: this.clock() + this.ttlMs });
    return { token, expiresInS: Math.round(this.ttlMs / 1000) };
  }

  /** Spends `token` on `tool` with `args`: why it does not hold, or null when it does. */
  spend(token: string, tool: string, args: Record<string, unknown>): string | null {
    const held = this.held.get(token);
    if (held === undefined) return "the confirm token is unknown or already spent";
    this.held.delete(token);
    if (held.until < this.clock()) return "the confirm token has expired";
    if (held.tool !== tool || held.args !== canonical(args))
      return "the confirm token was issued for another call; a token confirms exactly the plan it came with";
    return null;
  }
}

/** JSON with sorted keys, so the same arguments in another order bind the same token. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
    .join(",")}}`;
}

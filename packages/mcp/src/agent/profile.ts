// The agent profile on an MCP Server (card E8.18, ADR 0060): the listing with
// annotations, the dispatch with argument checks, confirm tokens and the
// replay guard, the two actors of delegated authority, memory_simulate over
// the session's recording, and the resources and prompts of one registry.
import { randomUUID } from "node:crypto";
import { type Actor, loadPreset, type PresetName, type WorkloadStep } from "@engram/core";
import type { EngramClient } from "@engram/sdk";
import { attested, currentAttestation } from "@engram/server";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { Value } from "typebox/value";
import { builtinRegistry, mergeRegistry, type Registry } from "../resources.ts";
import { skillRegistry } from "../skill.ts";
import {
  type AgentTool,
  ANSWER_META,
  answered,
  ConfirmTokens,
  compactSchema,
  DELEGATION_HEADER,
  errorResult,
  json,
  nextLine,
  type ToolContext,
  type ToolResult,
} from "./kit.ts";
import { AGENT_TOOLS, TOOLSETS } from "./tools.ts";

/** Who governance acts are made as: the launch principal with source user, or with source model. */
export type Authority = "delegated" | "model";

/** The agent profile's options (createMcpServer's, with `tools: "agent"`). */
export interface AgentProfileOptions {
  /** `delegated` (the default): governance acts as the launch principal with source user. */
  authority?: Authority;
  /** The client of governance acts; the content client unless given (over --server, its own credential). */
  authorityClient?: EngramClient;
  /** The toolsets listed besides `core`; every one when absent. */
  toolsets?: readonly string[];
  /** Tools card E8.20's CLI supplies, listed after the built-in ones. */
  extraTools?: readonly AgentTool[];
  /** Resources, templates and prompts card E8.19 supplies. */
  extraRegistry?: Partial<Registry>;
  /**
   * The launch actor is self-asserted on a served transport (`--http
   * --insecure-loopback`): a replay is then refused, as the HTTP API
   * refuses it (ADR 0046, decision 7), and so is an ask of a twin (card
   * TW13, ADR 0063 decision 6).
   */
  selfAsserted?: boolean;
  /** A fresh confirm token; a random UUID unless a test injects one. */
  confirmToken?: () => string;
  /** The clock confirm tokens expire by, in milliseconds; the wall clock unless injected. */
  clock?: () => number;
}

/** What the agent profile shares with the c7 profile's construction. */
export interface ProfileBase {
  client: EngramClient;
  actor: Actor;
  now: () => string;
  newId: () => string;
  maxSteps: number;
}

/** The toolsets the agent profile and `extraTools` name. */
export const toolsetsOf = (extra: readonly AgentTool[] = []) => [
  ...new Set([...TOOLSETS, ...extra.map((t) => t.toolset)]),
];

/** The tools a session lists, in order: the built-in ones of its toolsets, then the extra ones. */
export function agentTools(options: AgentProfileOptions = {}): AgentTool[] {
  const extra = options.extraTools ?? [];
  const known = toolsetsOf(extra);
  const unknown = (options.toolsets ?? []).filter((s) => !known.includes(s));
  if (unknown.length > 0)
    throw new Error(`unknown toolset ${unknown.join(", ")}; the toolsets are ${known.join(", ")}`);
  const names = [...AGENT_TOOLS, ...extra].map((t) => t.name);
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice !== undefined) throw new Error(`MCP agent profile: the tool ${twice} is defined twice`);
  const on = (t: AgentTool) =>
    t.toolset === "core" || options.toolsets === undefined || options.toolsets.includes(t.toolset);
  return [...AGENT_TOOLS, ...extra].filter(on);
}

const compacted = new WeakMap<object, AgentTool["parameters"]>();
/** A tool's parameters as they are listed and as a call is checked by, one schema for both. */
export function parametersOf(t: AgentTool): AgentTool["parameters"] {
  const held = compacted.get(t.parameters);
  if (held !== undefined) return held;
  const made = compactSchema(t.parameters) as AgentTool["parameters"];
  compacted.set(t.parameters, made);
  return made;
}

/**
 * The agent profile's listing as MCP sends it: name, description, schema and
 * annotations. The title is said once, in the annotations, where every
 * version of the protocol that knows one looks (card GV59e2): the newer top
 * level field only comes before it.
 */
export function agentToolList(options: AgentProfileOptions = {}) {
  return agentTools(options).map((t) => ({
    name: t.name,
    description: t.description,
    // TypeBox schemas are JSON Schema; the round trip drops TypeBox's symbol keys.
    inputSchema: JSON.parse(JSON.stringify(parametersOf(t))) as { type: "object" },
    annotations: { title: t.title, ...t.annotations },
  }));
}

/**
 * An answer's words, with the rules it was decided under and does not name on
 * a line of their own: a model is given the words alone (ToolResult), and a
 * decision is never without its rule. The line is the second, under what was
 * decided: what ends an answer is its `next:` line, or a text the model is to
 * pass on exactly, and neither is added to.
 */
function withRules(r: ToolResult): string {
  if (r.data === true || r.structured === undefined) return r.text;
  const { policy_id, rule, entries } = r.structured;
  const each = Array.isArray(entries)
    ? entries.map((e) => (e as Record<string, unknown> | null)?.policy_id)
    : [];
  const unsaid = [policy_id, rule, ...each].filter(
    (x): x is string => typeof x === "string" && !r.text.includes(x),
  );
  if (unsaid.length === 0) return r.text;
  const [first, ...rest] = r.text.split("\n");
  return [first, `rule: ${[...new Set(unsaid)].join(", ")}`, ...rest].join("\n");
}

/** A tool result as MCP sends it, its `next:` line rendered for the session's listing. */
const asCall = (r: ToolResult, listed: ReadonlySet<string>, delegated: boolean): CallToolResult => {
  const said = withRules(r);
  const text =
    r.next === undefined
      ? said
      : `${said}
${r.next.line === undefined ? nextLine(r.next.outcome, r.next, listed, delegated) : `next: ${r.next.line}`}`;
  // Said once (ToolResult): the structured content only where it is all of the
  // answer, since a harness that is given one shows its model nothing else.
  return {
    content: [{ type: "text", text }],
    ...(r.structured === undefined
      ? {}
      : r.data === true
        ? { structuredContent: r.structured }
        : { _meta: { [ANSWER_META]: r.structured } }),
    ...(r.isError === true ? { isError: true } : {}),
  };
};

/**
 * `client` with DELEGATION_HEADER on every request it sends (review finding
 * 3): a workspace served under the waiver attests the request's events as
 * delegated by it; with credentials the authority key's delegation mark does.
 */
export function delegatingClient(client: EngramClient): EngramClient {
  const mark = <F extends (path: never, init?: never) => unknown>(f: F): F =>
    ((path: never, init?: { headers?: Record<string, string> }) =>
      (f as unknown as (p: never, i: unknown) => unknown)(path, {
        ...(init ?? {}),
        headers: { ...(init?.headers ?? {}), [DELEGATION_HEADER]: "mcp" },
      })) as unknown as F;
  return { ...client, POST: mark(client.POST), GET: mark(client.GET) } as EngramClient;
}

/** The key a bound plan takes beside the arguments in a confirm token (card TW12); no argument can be named so. */
const BOUND_PLAN = "#plan";

/** Sets the agent profile's handlers on `server`; returns the tools it lists. */
export function installAgentProfile(
  server: Server,
  base: ProfileBase,
  options: AgentProfileOptions = {},
): AgentTool[] {
  const tools = agentTools(options);
  const delegated = (options.authority ?? "delegated") === "delegated";
  const content: Actor = { ...base.actor, source: "model" };
  const authority: Actor = delegated ? { ...base.actor, source: "user" } : content;
  const given = options.authorityClient ?? base.client;
  const authorityClient = delegated ? delegatingClient(given) : given;
  const confirms = new ConfirmTokens(
    options.confirmToken ?? (() => randomUUID()),
    options.clock ?? Date.now,
  );
  /** The Plane calls this session made, in order: memory_simulate's workload. */
  const steps: WorkloadStep[] = [];
  let overflowed = false;
  /** The guards that named an audience (card GV34), which are no steps of the workload. */
  let heardGuards = 0;
  const names = tools.map((t) => t.name);
  const listedSet = new Set(names);

  const repeatable = new Set<string>();
  const context = (requestId: string, say?: (line: string) => void): ToolContext => ({
    content,
    authority,
    delegated,
    client: base.client,
    authorityClient,
    // A delegated act's events are attested as such (ADR 0060): in process
    // the workspace's attesting log writes the row; a served call's own
    // credential is attested by its server.
    asAuthority: (fn) => {
      if (!delegated) return fn();
      const outer = currentAttestation();
      return attested(
        {
          surface: outer?.surface ?? "mcp_stdio",
          method: "delegated",
          actor: authority.id,
          issuer: outer?.issuer ?? null,
          subject: outer?.subject ?? null,
        },
        fn,
      );
    },
    now: base.now,
    newId: base.newId,
    requestId,
    say,
    record: (step) => {
      if (steps.length < base.maxSteps) steps.push(step);
      else overflowed = true;
    },
    leaveOutHeard: () => {
      heardGuards++;
    },
    repeatable,
    listed: () => names,
    // Card TW8: a yes or no asked of the person through the client, where the
    // client declared form elicitation (MCP 2025-11-25; the pinned SDK's
    // elicitInput). Its answer is the client application's: recorded, never
    // taken as the person's act on its own (ADR 0067).
    ask: async (message, field) => {
      if (server.getClientCapabilities()?.elicitation?.form === undefined) return "unsupported";
      const r = await server.elicitInput({
        mode: "form",
        message,
        requestedSchema: {
          type: "object",
          properties: { confirm: { type: "boolean", title: field } },
          required: ["confirm"],
        },
      });
      if (r.action !== "accept") return r.action;
      return r.content?.confirm === true ? "accept" : "decline";
    },
  });

  const simulate = async (args: Record<string, unknown>): Promise<ToolResult> => {
    if (overflowed)
      return errorResult(
        "failure",
        `memory_simulate: this session made more than ${base.maxSteps} calls, the most it records; a replay of only some of them would not be this session's, so start a new session to simulate`,
      );
    const candidate =
      args.candidate === undefined ? undefined : loadPreset(args.candidate as PresetName);
    const actors: Record<string, Actor> = delegated
      ? { agent: content, authority }
      : { agent: content };
    // Under model authority, an authority act was made as the content actor.
    const workload = steps.map((s) =>
      !delegated && s.as === "authority" ? { ...s, as: "agent" } : s,
    );
    const answer = await base.client.POST("/api/v1/simulate", {
      body: {
        workload: { id: "session", actors, steps: workload },
        ...(candidate ? { policy: candidate } : {}),
      },
    });
    if (answer.data === undefined)
      return errorResult(
        "failure",
        `memory_simulate: the plane answered ${answer.response.status}`,
      );
    // Card GV34: said only when there is one, so every other report is what it was.
    const report: Record<string, unknown> =
      heardGuards === 0
        ? (answer.data as Record<string, unknown>)
        : {
            ...(answer.data as Record<string, unknown>),
            left_out: {
              guards_with_an_audience: heardGuards,
              why: "a session does not hold what an audience's members may read, so a guard that named one is not replayed",
            },
          };
    return answered(report);
  };

  const call = async (
    name: string,
    args: Record<string, unknown>,
    requestId: string,
    say?: (line: string) => void,
  ): Promise<ToolResult> => {
    const tool = tools.find((t) => t.name === name);
    if (tool === undefined)
      return errorResult("invalid", `engram: no tool named ${name}; memory_context lists them`);
    const parameters = parametersOf(tool);
    if (!Value.Check(parameters, args)) {
      const problems = [...Value.Errors(parameters, args)]
        .map((e) => `${e.instancePath || "arguments"}: ${e.message}`)
        .join("; ");
      return errorResult("invalid", `${name}: invalid arguments: ${problems}`, {
        example: tool.example,
      });
    }
    if (tool.replay === true && options.selfAsserted === true)
      return errorResult(
        "deny",
        `${name}: a replay is taken only from a verified actor (ADR 0046, decision 7), and this server's actor is self-asserted (--insecure-loopback); serve with credentials or launch it over stdio`,
      );
    if (tool.asks === true && options.selfAsserted === true)
      return errorResult(
        "deny",
        `${name}: a twin is asked only by a verified asker, since it reads as the asker (ADR 0063, decision 6), and this server's actor is self-asserted (--insecure-loopback); serve with credentials or launch it over stdio`,
      );
    // Card GV50, item 4: an erasure, as POST /erase refuses it under the waiver.
    if (tool.verifiedOnly === true && options.selfAsserted === true)
      return errorResult(
        "deny",
        `${name}: a person scope is erased only by a verified actor (card GV50, ADR 0071's amendment of 2026-12-23), and this server's actor is self-asserted (--insecure-loopback); serve with credentials or launch it over stdio`,
      );
    const { confirm: token, ...plain } = args;
    const ctx = context(requestId, say);
    let plan: string | undefined;
    // What a plan rests on besides the arguments (card TW12), bound into the token with them.
    let bound: unknown;
    try {
      const planned = await tool.confirm?.(plain, ctx);
      if (typeof planned === "object") {
        plan = planned.text;
        bound = planned.bound;
      } else plan = planned;
    } catch (e) {
      return errorResult("failure", `${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
    const binds = bound === undefined ? plain : { ...plain, [BOUND_PLAN]: bound };
    if (plan !== undefined) {
      if (token === undefined) {
        const issued = confirms.issue(name, binds);
        return {
          text: `plan: ${plan}\nconfirm: ${issued.token}\nnext: to carry it out, call ${name} again with the same arguments and confirm set to this token within ${issued.expiresInS} seconds; otherwise do nothing.`,
          structured: {
            outcome: "plan",
            plan,
            confirm: issued.token,
            expires_in_s: issued.expiresInS,
          },
        };
      }
      const why = confirms.spend(String(token), name, binds);
      if (why !== null)
        return errorResult(
          "confirm",
          `${name}: ${why}${bound === undefined ? "" : ", or what it rests on changed since it was shown"}; nothing was done`,
        );
    }
    if (tool.name === "memory_simulate") return simulate(plain);
    try {
      return await tool.run(plain, bound === undefined ? ctx : { ...ctx, confirmed: bound });
    } catch (e) {
      return errorResult("failure", `${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const memoryGet = (ctx: ToolContext, itemId: string) => {
    const get =
      tools.find((t) => t.name === "memory_get") ??
      AGENT_TOOLS.find((t) => t.name === "memory_get");
    if (get === undefined) throw new Error("memory_get is missing");
    return get.run({ item_id: itemId }, ctx);
  };
  const policyText = async (ctx: ToolContext) => {
    const answer = await ctx.client.GET("/api/v1/policy");
    return json(answer.data ?? { error: `the plane answered ${answer.response.status}` });
  };
  // Card E8.19: the skill and the loops' prompts, beside the profile's own resources.
  const registry = mergeRegistry(
    mergeRegistry(builtinRegistry(memoryGet, policyText), skillRegistry(names)),
    options.extraRegistry,
  );

  let list: ReturnType<typeof agentToolList> | undefined;
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    list ??= agentToolList(options);
    return { tools: list };
  });
  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const { name, _meta } = request.params;
    // Card GV59d6: a client that gave a progress token is told at once what
    // the call does, before it holds the process. The first line is the same
    // whatever the log holds, so it says nothing of what the actor may not read.
    const progressToken = _meta?.progressToken;
    let said = 0;
    const say =
      progressToken === undefined
        ? undefined
        : (message: string) => {
            const params = { progressToken, progress: ++said, message };
            void extra
              .sendNotification({ method: "notifications/progress", params })
              .catch(() => undefined);
          };
    if (say !== undefined && tools.some((t) => t.name === name)) {
      say(`${name}: working`);
      // Over HTTP a notification leaves in a later turn, which the call may not give for seconds.
      await new Promise((done) => setImmediate(done));
    }
    return asCall(
      await call(
        name,
        (request.params.arguments ?? {}) as Record<string, unknown>,
        String(extra.requestId),
        say,
      ),
      listedSet,
      delegated,
    );
  });
  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: registry.resources.map(({ read: _read, ...r }) => r),
  }));
  server.setRequestHandler(ListResourceTemplatesRequestSchema, async () => ({
    resourceTemplates: registry.templates.map(({ read: _read, match: _match, ...t }) => t),
  }));
  server.setRequestHandler(ReadResourceRequestSchema, async (request, extra) => {
    const { uri } = request.params;
    const ctx = context(String(extra.requestId));
    const fixed = registry.resources.find((r) => r.uri === uri);
    if (fixed !== undefined)
      return { contents: [{ uri, mimeType: fixed.mimeType, text: await fixed.read(ctx) }] };
    for (const t of registry.templates) {
      const vars = t.match(uri);
      if (vars !== undefined)
        return { contents: [{ uri, mimeType: t.mimeType, text: await t.read(ctx, vars) }] };
    }
    throw new Error(`engram: no resource at ${uri}`);
  });
  if (registry.prompts.length > 0) {
    server.setRequestHandler(ListPromptsRequestSchema, async () => ({
      prompts: registry.prompts.map(({ messages: _m, ...p }) => p),
    }));
    server.setRequestHandler(GetPromptRequestSchema, async (request) => {
      const prompt = registry.prompts.find((p) => p.name === request.params.name);
      if (prompt === undefined) throw new Error(`engram: no prompt named ${request.params.name}`);
      return { messages: await prompt.messages(request.params.arguments ?? {}) };
    });
  }
  return tools;
}

/** Whether a registry has prompts, for the server's declared capabilities: the skill's, or an extra registry's. */
export const hasPrompts = (options: AgentProfileOptions) =>
  (skillRegistry(agentTools(options).map((t) => t.name)).prompts ?? []).length > 0 ||
  (options.extraRegistry?.prompts ?? []).length > 0;

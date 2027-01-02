// Card E8.20: the local operations as MCP tools, each running its own CLI
// command through runCli (./context.ts), so the tool and the command are one
// implementation: doctor, discover, the API keys, the operator key, log
// verify and checkpoint, log rollup and seal (card GV18), audit verify and
// ropa, verify-receipt, hook install;
// and the one tool with no command, a signing key for receipts, reports and
// checkpoints, which the CLI leaves to the operator's own tooling.
import { generateKeyPairSync } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, rmdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type DurabilityReported, plans } from "@engram/core";
import { canonical as canonicalArgs } from "@engram/mcp";
import {
  DISCLOSURES,
  listKeys,
  loadOperatorKey,
  maskKey,
  NONINTERFERENCE_LIMITS,
  OPERATOR_KEY_ENV,
  revokeKey,
} from "@engram/server";
import { CUTS_FOLDER, canonical, within } from "../secret-places.ts";
import { publicKeyText } from "../signing.ts";
import {
  answerOf,
  askPersonFirst,
  authorityOf,
  type CliTool,
  checkedPath,
  claimNew,
  jsonOf,
  KEY_FOLDER,
  logArg,
  pathArg,
  pathsArg,
  runCli,
  SECRETS_FOLDER,
  secretFolder,
  type ToolAnnotations,
  type ToolAnswer,
  type ToolContext,
  type ToolPlan,
  ToolRefusal,
  type ToolSchema,
  workspaceFolder,
  writeSecret,
} from "./context.ts";
import { GATEWAY_PROBE } from "./gateway.ts";

const str = (description: string) => ({ type: "string" as const, description });
const strs = (description: string) => ({
  type: "array" as const,
  description,
  items: { type: "string" as const },
});
const bool = (description: string) => ({ type: "boolean" as const, description });
const schema = (properties: ToolSchema["properties"], required: string[] = []): ToolSchema => ({
  type: "object",
  properties,
  ...(required.length === 0 ? {} : { required }),
  additionalProperties: false,
});
const notes = (
  title: string,
  o: { readOnly?: boolean; destructive?: boolean; idempotent?: boolean },
): ToolAnnotations => ({
  title,
  readOnlyHint: o.readOnly === true,
  destructiveHint: o.destructive === true,
  idempotentHint: o.idempotent === true,
  openWorldHint: false,
});

/** A time as a file name may carry it. */
export const stamp = (now: string) => now.replace(/[:.]/g, "-");

/** `--flag value` when the value is given. */
const flag = (name: string, value: string | undefined) =>
  value === undefined ? [] : [`--${name}`, value];
const flags = (name: string, values: readonly string[]) => values.flatMap((v) => [`--${name}`, v]);

/** The launch's policy flag, which every command that loads a policy takes. */
const policyFlag = (ctx: ToolContext) => flag("policy", ctx.launch.policy);

/** The launch's store, as a command that rereads it takes it; none over --server. */
const storeFlags = (ctx: ToolContext) =>
  ctx.launch.server !== undefined || ctx.launch.root === undefined
    ? []
    : [
        ...flag("store", ctx.launch.store),
        ...flag("root", ctx.launch.root),
        ...flag("owner", ctx.launch.owner),
      ];

/** The key file the API key tools use: `keys`, checked, else <workspace>/keys.json. */
const keysFile = (ctx: ToolContext, args: Record<string, unknown>) =>
  pathArg(ctx, args, "keys", "keyfile") ?? join(workspaceFolder(ctx), "keys.json");

const KEYS_ARG = str(
  "the key file engram serve --keys reads (default keys.json in the workspace's .engram folder)",
);
const DB_ARG = str("a log file on this machine (default the log this server opened)");
const CHECKPOINT_ARG = strs(
  "checkpoint files kept outside the log (engram_log_checkpoint's out); the log must extend each",
);

export const DOCTOR: CliTool = {
  name: "engram_doctor",
  toolset: "machine",
  example: {},
  command: "doctor",
  description:
    "Check this machine's Engram: the log, the policy, the store and adapters, provider keys (by name only), the pins and Node. Read only; creates nothing. Returns each check as ok, warn, fail or skip.",
  inputSchema: schema({
    // The listing's description budget is spent (4500 characters), so the declared list is said here.
    disclosure: bool(
      "also return the declared list: per route, each answer field that may still depend on what you may not read, why, and what --noninterference does with it",
    ),
  }),
  annotations: notes("Check the installation", { readOnly: true, idempotent: true }),
  authority: false,
  disclosure: {
    from: "whole",
    under: "stripped",
    reason:
      "doctor reads the whole log and this machine (the log's digest key and its adoption notes, the store, the pins); under the option it answers the declared list and its limits alone, which no actor's act moves",
  },
  async run(args, ctx) {
    if (ctx.launch.noninterference === true)
      return {
        ok: true,
        text: `${this.name}: under --noninterference only the declared list (${DISCLOSURES.length} fields) and its limits; the checks read the whole log and this machine, so the operator runs engram doctor on the machine`,
        structured: {
          verdict: "stripped",
          disclosure: DISCLOSURES,
          noninterference_limits: NONINTERFERENCE_LIMITS,
        },
      };
    const served = ctx.launch.server !== undefined;
    const db = served ? undefined : ctx.launch.db;
    const r = await runCli(
      [
        "doctor",
        "--json",
        ...flag("db", db),
        ...policyFlag(ctx),
        ...(served ? [] : flag("root", ctx.launch.root)),
        // Card GV6's review: the mode this session's log commits under, as
        // engram mcp --durability opened it, not the backend's default.
        ...(served ? [] : flag("durability", ctx.launch.durability)),
        ...(args.disclosure === true ? ["--disclosure"] : []),
      ],
      ctx,
    );
    const answer = answerOf(this.name, r, DOCTOR_VERDICTS);
    if (!served) return answer;
    // Card GV53 (card GV6's review): the server states its mode on GET /viewer.
    // One that refuses the question or does not answer states nothing: the
    // check stays skipped, saying which.
    const viewer = await ctx.client.GET("/api/v1/viewer").then(
      ({ data, response }): ServedMode =>
        data === undefined
          ? { answered: false, why: `refused it (HTTP ${response.status})` }
          : { answered: true, mode: data.durability },
      (): ServedMode => ({ answered: false, why: "did not answer it" }),
    );
    return serversDurability(answer, ctx.launch.server ?? "", viewer);
  },
};

/** engram doctor's verdict by its exit code. */
const DOCTOR_VERDICTS = { 0: "every check passed", 1: "a check failed" } as const;

/** What GET /viewer said of the server's durability mode: the mode, none (a server older than the field), or no answer. */
export type ServedMode =
  | { answered: true; mode?: DurabilityReported | undefined }
  | { answered: false; why: string };

/**
 * Card GV6's review: over --server the log is the server's, whose mode no
 * check on this machine can read (a SQLite connection's synchronous is its
 * own). Card GV53: the server states the mode its connection reports on GET
 * /viewer, and the check gives it the status and the words doctor gives a
 * log on this machine (durabilityWords), so normal is a warning here too. A
 * server that states none, refuses the question or does not answer leaves
 * the check skipped, saying which. The verdict and the counts are then
 * recomputed from the checks as they now stand, so an answer never says a
 * check failed when the one that failed here was the durability check this
 * replaced.
 */
export async function serversDurability(
  answer: ToolAnswer,
  server: string,
  viewer: ServedMode,
): Promise<ToolAnswer> {
  const s = answer.structured as {
    checks?: { name: string; status: string; detail: string; next?: string }[];
    exit?: number;
    verdict?: string;
  };
  if (!answer.ok || !Array.isArray(s?.checks)) return answer;
  for (const c of s.checks)
    if (c.name === "durability") {
      // What to do about the check this replaces is nothing to do with the server's.
      delete c.next;
      if (!viewer.answered || viewer.mode === undefined) {
        const silent = viewer.answered
          ? "this server does not state it on GET /viewer"
          : `asked on GET /viewer, this server ${viewer.why}`;
        c.status = "skip";
        c.detail = `the log is the server's (${server}): its durability mode is the server's to state, and ${silent}`;
      } else {
        const { durabilityWords } = await import("../doctor.ts");
        const { status, survives } = durabilityWords(viewer.mode);
        c.status = status;
        c.detail = `the log is the server's (${server}), which states on GET /viewer that it commits under durability ${viewer.mode}: ${survives}`;
      }
    }
  const failed = s.checks.filter((c) => c.status === "fail").length;
  const warned = s.checks.filter((c) => c.status === "warn").length;
  const exit = failed > 0 ? 1 : 0;
  const verdict = DOCTOR_VERDICTS[exit];
  return {
    ...answer,
    text: `${DOCTOR.name}: ${verdict}`,
    structured: { ...s, failed, warned, verdict, exit },
  };
}

export const DISCOVER: CliTool = {
  name: "engram_discover",
  toolset: "machine",
  example: {},
  command: "discover",
  description:
    "Find harness memory files (CLAUDE.md, AGENTS.md, rules, Claude and Codex memory) outside every store root, in the home and project: paths, sizes and times, never content.",
  inputSchema: schema({
    project: strs("more project folders to walk, besides this one"),
    root: strs("more store roots, besides this server's own"),
  }),
  annotations: notes("Find harness memory files", { readOnly: true, idempotent: true }),
  authority: false,
  disclosure: {
    from: "whole",
    under: "limit",
    reason:
      "it counts harness memory files in this machine's home and project folders, never the log, so no actor's act in the log moves it; it does tell what is on this machine",
  },
  async run(args, ctx) {
    const roots = [
      ...(ctx.launch.root === undefined ? [] : [ctx.launch.root]),
      ...pathsArg(ctx, args, "root", "listing"),
    ];
    const r = await runCli(
      [
        "discover",
        "--json",
        "--home",
        ctx.io.home,
        ...flags("project", [ctx.io.cwd, ...pathsArg(ctx, args, "project", "listing")]),
        ...flags("root", roots),
      ],
      ctx,
    );
    return answerOf(this.name, r, { 0: "counted" });
  },
};

/**
 * Writes a created key to its secret file; a key whose secret could not be
 * kept is never left usable (finding E8.20-6): it is revoked, and when the
 * revoke fails too both errors are said and the key is named by id as one
 * that may still be active. `ops` are the two file operations.
 */
export function keepSecret(
  made: { key: string; id: string },
  secret: string,
  keys: string,
  ops: { write(path: string, text: string): void; revoke(id: string): unknown },
): void {
  try {
    ops.write(secret, `${made.key}\n`);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    try {
      ops.revoke(made.id);
    } catch (r) {
      throw new ToolRefusal(
        `the key's file could not be written (${why}), and revoking the key failed too (${r instanceof Error ? r.message : String(r)}): key ${made.id} in ${keys} may still be active; revoke it with engram_key_revoke`,
        "failure",
      );
    }
    throw new ToolRefusal(
      `the key's file could not be written (${why}); key ${made.id} was revoked, so no usable key is left`,
      "failure",
    );
  }
}

/** The actors a key may name: the launch principal, or its import actor. */
function keyActor(ctx: ToolContext, kind: unknown) {
  const self = ctx.content;
  const id = kind === "import" ? `import:${self.id}` : self.id;
  return { id, level: self.level, memberships: self.memberships };
}

/** The expiry a key is made with: the one given, or 30 days from now. */
const keyExpiry = (args: Record<string, unknown>, ctx: ToolContext) =>
  (args.expires as string | undefined) ??
  new Date(Date.parse(ctx.io.now()) + 30 * 86_400_000).toISOString();

/**
 * Why a key's arguments are refused before anything is made (cards TW38 and
 * TW62): an import actor's key is never user-sourced; a key above this
 * session's own (an import key, or a user key not marked for delegation) is
 * made only as the person's act, `as_person`, under delegated authority.
 */
function keyProblem(args: Record<string, unknown>): void {
  // Finding E8.20-4: an import actor's key is never user-sourced.
  if (args.source === "user" && args.for === "import")
    throw new ToolRefusal(
      "an import actor's key is never user-sourced: give source model with for import",
    );
  if (args.as_person === true && args.source === "model")
    throw new ToolRefusal(
      "a model key never outranks this session; as_person makes a user or import key for your person",
    );
  if (args.source === "import" && args.as_person !== true)
    throw new ToolRefusal(
      "an import-sourced key would record what it writes as imported, above this session's own content (model): set as_person to make it as your person's act, on a plan, a notice to them until seen",
      "invalid",
      "call engram_key_create again with as_person true, when your person asks for such a key",
    );
}

/** The plan of a key made as the person's act (card TW62), in core's words (plans.key). */
function keyPlan(args: Record<string, unknown>, ctx: ToolContext): string {
  const actor = keyActor(ctx, args.for);
  return plans.key(actor.id, String(args.source), keyExpiry(args, ctx));
}

export const KEY_CREATE: CliTool = {
  name: "engram_key_create",
  disclosure: {
    from: "own",
    reason:
      "a key for this session's own principal, written to a new owner-only file; it answers that key's id, path and masked form and records it through POST /keys/record",
  },
  toolset: "keys",
  example: { source: "model" },
  command: "key create",
  description:
    "Create an API key engram serve accepts for this session's principal (or its import actor). Without as_person it never outranks you: a model key or a delegate user key; as_person makes your person's own user or import key, on a plan. Goes to an owner-only file; answers its path, id and masked form.",
  inputSchema: schema(
    {
      source: {
        type: "string",
        description:
          "model: the agent's content (with for import, its import actor's); user: a delegate key for governance acts, whose writes of content the server records as model, or with as_person the person's own; import: only with as_person",
        enum: ["model", "user", "import"],
      },
      for: {
        type: "string",
        description: "self (default): this principal; import: its import actor import:<principal>",
        enum: ["self", "import"],
      },
      as_person: {
        type: "boolean",
        description:
          "make a key that outranks you (user, not delegate; or import) as your person's act, when they ask: a plan first, recorded in the log and a notice to them until seen",
      },
      expires: str("when the key stops being accepted, ISO 8601 UTC (default 30 days from now)"),
      keys: KEYS_ARG,
      secret_out: str(
        "the file the key is written to; it must not exist (default secrets/<id>.key in the workspace's .engram folder)",
      ),
    },
    ["source"],
  ),
  annotations: notes("Create an API key", {}),
  authority: true,
  async plan(args, ctx) {
    if (args.as_person !== true) return undefined;
    authorityOf(ctx, "making a key that outranks this session");
    keyProblem(args);
    return { tool: this.name, steps: [keyPlan(args, ctx)], resolved: { ...args } };
  },
  async run(args, ctx) {
    const authority = authorityOf(ctx, "creating an API key");
    // Card TW38: a key this session makes never outranks it, unless it is
    // made as the person's act (card TW62): a user key not marked for
    // delegation or an import key, on a plan, recorded in the log.
    keyProblem(args);
    const outranks = args.as_person === true;
    const keys = keysFile(ctx, args);
    // Confined to the secrets and key folders, never over a file (E8.20-4).
    const given = pathArg(ctx, args, "secret_out", "secret");
    const actor = keyActor(ctx, args.for);
    const expires = keyExpiry(args, ctx);
    const plan = outranks ? plans.key(actor.id, String(args.source), expires) : undefined;
    const asked = outranks
      ? await askPersonFirst(ctx, `make a ${String(args.source)} key for ${actor.id}`)
      : {};
    if (asked === null)
      return {
        ok: true,
        text: `${this.name}: your person declined the key when the client asked them; nothing was made`,
        structured: { outcome: "declined" },
      };
    const r = await runCli(
      [
        "key",
        "create",
        "--keys",
        keys,
        "--as",
        actor.id,
        "--level",
        actor.level,
        ...flags("member", actor.memberships),
        "--source",
        args.source as string,
        "--expires",
        expires,
        ...(args.source === "user" && !outranks ? ["--delegate"] : []),
        // Card TW62's review, finding 1: the key file marks it as made by an
        // agent for its person, so every act with it is attested delegated.
        ...(plan === undefined ? [] : ["--minted-plan", plan]),
        "--json",
      ],
      ctx,
    );
    // The command printed the key once; it goes to the file and nowhere else.
    const made = r.code === 0 ? (JSON.parse(r.out) as { key: string; id: string }) : undefined;
    if (made === undefined) return answerOf(this.name, { ...r, out: "" });
    const secret = given ?? join(workspaceFolder(ctx), SECRETS_FOLDER, `${made.id}.key`);
    keepSecret(made, secret, keys, {
      write: writeSecret,
      revoke: (id) => revokeKey(keys, id, ctx.io.now()),
    });
    // Card TW62: a key that outranks the agent is recorded in the log, named
    // as the agent's act for its person; one the plane does not record is
    // revoked, so no such key is left unrecorded.
    if (plan !== undefined) {
      const recorded = await ctx
        .asAuthority(() =>
          ctx.authorityClient.POST("/api/v1/keys/record", {
            body: {
              actor: authority,
              key: { id: made.id, actor: actor.id, source: args.source as never, expires },
              // In process the plane reads the key file this key was written to.
              ...(ctx.launch.server === undefined ? { keys_file: keys } : {}),
              plan,
              ...asked,
            },
          }),
        )
        .catch((e: unknown) => ({ data: undefined, error: e }));
      const event = (
        recorded.data as
          | { event?: { decision: string; reason: string; policy_id: string } }
          | undefined
      )?.event;
      if (event?.decision !== "allow") {
        revokeKey(keys, made.id, ctx.io.now());
        throw new ToolRefusal(
          `the plane did not record the key (${event === undefined ? "no answer" : `${event.policy_id}: ${event.reason}`}), so key ${maskKey(made.id, made.key.slice(-4))} was revoked`,
          "deny",
        );
      }
    }
    const masked = maskKey(made.id, made.key.slice(-4));
    return {
      ok: true,
      text: `${this.name}: key ${masked} for ${actor.id} (source ${args.source as string}), expires ${expires}; the key is in ${secret}, readable by its owner only; ${keys} holds its hash; ${
        outranks
          ? `your person's own key, made by you for them under delegated authority: what it writes is recorded at ${args.source as string}, above your model, and the log records it as your act, a notice to them until seen`
          : args.source === "user"
            ? "a delegate key: its governance acts are the person's, attested delegated, and what it writes as content is recorded as model, so it never outranks this session"
            : "what it writes is recorded as model, so it never outranks this session"
      }`,
      structured: {
        id: made.id,
        key: masked,
        secret_file: secret,
        keys_file: keys,
        actor: { ...actor, source: args.source },
        delegate: args.source === "user" && !outranks,
        content_recorded_as: outranks ? args.source : "model",
        expires,
        ...(plan === undefined ? {} : { plan }),
      },
    };
  },
};

export const KEY_LIST: CliTool = {
  name: "engram_key_list",
  toolset: "keys",
  example: {},
  command: "key list",
  description:
    "List a key file's API keys, masked, each with its actor, source, expiry and status (active, expired, revoked). Never a key or its hash.",
  inputSchema: schema({ keys: KEYS_ARG }),
  annotations: notes("List API keys", { readOnly: true, idempotent: true }),
  authority: false,
  disclosure: {
    from: "whole",
    under: "stripped",
    reason:
      "a key file holds every principal's keys, so others' keys made or revoked move the list; under the option it lists this session's own principal's keys alone",
  },
  async run(args, ctx) {
    const r = await runCli(["key", "list", "--keys", keysFile(ctx, args), "--json"], ctx);
    const answer = answerOf(this.name, r, { 0: "listed" });
    if (ctx.launch.noninterference !== true || !Array.isArray(answer.structured.keys))
      return answer;
    const own = ownActors(ctx);
    return {
      ...answer,
      structured: {
        ...answer.structured,
        keys: (answer.structured.keys as { actor: { id: string } }[]).filter((k) =>
          own.includes(k.actor.id),
        ),
      },
    };
  },
};

/** The actors whose keys are this session's own: its principal and its import actor. */
const ownActors = (ctx: ToolContext) => [ctx.content.id, `import:${ctx.content.id}`];

/**
 * The key a revoke names, checked: it exists and is this principal's own.
 * Under --noninterference another principal's key is refused in the words of
 * a key the file never held, so a revoke tells no one whose a key is.
 */
function ownKey(ctx: ToolContext, keys: string, id: string) {
  const all = listKeys(keys, ctx.io.now());
  const own = ownActors(ctx);
  const found = all.find(
    (k) =>
      (k.id === id || k.key === id) &&
      (ctx.launch.noninterference !== true || own.includes(k.actor.id)),
  );
  if (found === undefined)
    throw new ToolRefusal(
      ctx.launch.noninterference === true
        ? `no key ${id} of ${own.join(" or ")} in ${keys}`
        : `no key ${id} in ${keys}`,
    );
  if (!own.includes(found.actor.id))
    throw new ToolRefusal(
      `key ${found.key} is ${found.actor.id}'s; this session revokes only its own principal's keys (${own.join(", ")})`,
    );
  return found;
}

export const KEY_REVOKE: CliTool = {
  name: "engram_key_revoke",
  toolset: "keys",
  example: { id: "egk_0123456789ab" },
  command: "key revoke",
  description:
    "Revoke one of this principal's API keys for good (an id or masked form from engram_key_list). Irreversible: the first call answers a plan and a confirm token, the second carries the token.",
  inputSchema: schema(
    { id: str("the key's id or masked form, from engram_key_list"), keys: KEYS_ARG },
    ["id"],
  ),
  annotations: notes("Revoke an API key", { destructive: true, idempotent: true }),
  authority: true,
  disclosure: {
    from: "whole",
    under: "stripped",
    reason:
      "a key file holds every principal's keys, and a revoke of another's key named its owner; under the option it is refused as a key the file never held",
  },
  async plan(args, ctx): Promise<ToolPlan> {
    authorityOf(ctx, "revoking an API key");
    const keys = keysFile(ctx, args);
    const k = ownKey(ctx, keys, args.id as string);
    return {
      tool: this.name,
      steps: [
        `revoke key ${k.key} of ${k.actor.id} (source ${k.actor.source}), now ${k.status}, expiring ${k.expires}`,
        "every server reading this key file refuses it from its next request on; this cannot be undone",
      ],
      resolved: { id: k.id, keys },
    };
  },
  async run(args, ctx) {
    authorityOf(ctx, "revoking an API key");
    const keys = keysFile(ctx, args);
    const k = ownKey(ctx, keys, args.id as string);
    const r = await runCli(["key", "revoke", k.id, "--keys", keys], ctx);
    if (r.code !== 0) return answerOf(this.name, r);
    return {
      ok: true,
      text: `${this.name}: ${r.out.trim()}`,
      structured: { id: k.id, key: k.key, actor: k.actor.id, revoked: true, keys_file: keys },
    };
  },
};

export const OPERATOR_KEY_CREATE: CliTool = {
  name: "engram_operator_key_create",
  toolset: "keys",
  example: {},
  command: "operator-key create",
  description:
    "Create a new operator key file, which wraps the log's data keys under erasure.mode shred; never over a file, never in the log's folder or a repository. Answers its id and path, never the key.",
  inputSchema: schema({
    out: str(`the new key file (default ${KEY_FOLDER}/operator-<time>.key in the home folder)`),
  }),
  annotations: notes("Create an operator key", {}),
  authority: true,
  disclosure: {
    from: "own",
    reason:
      "a new key file of the operator's; it answers the new key's id and path, nothing the log holds",
  },
  async run(args, ctx) {
    authorityOf(ctx, "creating an operator key");
    const out =
      pathArg(ctx, args, "out", "secret") ??
      checkedPath(
        ctx,
        "out",
        join(ctx.io.home, KEY_FOLDER, `operator-${stamp(ctx.io.now())}.key`),
        "secret",
      );
    secretFolder(dirname(out));
    const db = ctx.launch.server === undefined ? ctx.launch.db : undefined;
    const r = await runCli(
      ["operator-key", "create", "--out", out, ...flag("db", db), "--json"],
      ctx,
    );
    return answerOf(this.name, r, { 0: "created" });
  },
};

/**
 * The rotations planned, by launch and arguments: a rotation's resolved
 * arguments (its default new key's path among them) are computed once, when
 * it is planned, so the confirm token, which binds the arguments, binds them
 * too, and the act writes the file its plan named (the review's minor).
 */
const planned = new Map<string, ReturnType<typeof resolveRotation>>();
const PLANNED_MAX = 256;

/** What a rotation will run with: its plan's, when it was planned. */
function rotation(args: Record<string, unknown>, ctx: ToolContext) {
  const key = `${ctx.io.home}\u0000${ctx.io.cwd}\u0000${canonicalArgs(args)}`;
  const held = planned.get(key);
  if (held !== undefined) return held;
  const fresh = resolveRotation(args, ctx);
  if (planned.size >= PLANNED_MAX) planned.delete(planned.keys().next().value as string);
  planned.set(key, fresh);
  return fresh;
}

/** What a rotation will run with, resolved: the current key, the new or existing one, the log. */
function resolveRotation(args: Record<string, unknown>, ctx: ToolContext) {
  if (args.out !== undefined && args.to !== undefined)
    throw new ToolRefusal("give out (a new key) or to (an existing key file), not both");
  const current =
    pathArg(ctx, args, "operator_key", "key") ??
    (ctx.io.env[OPERATOR_KEY_ENV]
      ? checkedPath(ctx, OPERATOR_KEY_ENV, ctx.io.env[OPERATOR_KEY_ENV], "key")
      : undefined);
  if (current === undefined)
    throw new ToolRefusal(
      `give operator_key, the key file the log's keys are wrapped under now, or launch with ${OPERATOR_KEY_ENV}`,
    );
  const to = pathArg(ctx, args, "to", "key");
  const out =
    to === undefined
      ? (pathArg(ctx, args, "out", "secret") ??
        checkedPath(
          ctx,
          "out",
          join(ctx.io.home, KEY_FOLDER, `operator-${stamp(ctx.io.now())}.key`),
          "secret",
        ))
      : undefined;
  return { current, to, out, db: logArg(ctx, args) };
}

export const OPERATOR_KEY_ROTATE: CliTool = {
  name: "engram_operator_key_rotate",
  toolset: "keys",
  example: {},
  command: "operator-key rotate",
  description:
    "Rewrap every data key and digest key of the log under a new operator key (or an existing one, to), recorded as an event; the old key then opens nothing in the log. Irreversible: a plan and a confirm token first.",
  inputSchema: schema({
    operator_key: str(`the current key file (default ${OPERATOR_KEY_ENV})`),
    out: str(`a new key file (default ${KEY_FOLDER}/operator-<time>.key in the home folder)`),
    to: str(
      "an existing key file to rotate to instead, so every log under the old key moves to one key",
    ),
    db: DB_ARG,
  }),
  annotations: notes("Rotate the operator key", { destructive: true }),
  authority: true,
  disclosure: {
    from: "whole",
    under: "refused",
    reason:
      "a rotation rewraps every live key of the whole log and answers how many, which every person scope and offboarding moves",
  },
  async plan(args, ctx): Promise<ToolPlan> {
    authorityOf(ctx, "rotating the operator key");
    const r = rotation(args, ctx);
    let from: string;
    try {
      from = loadOperatorKey(r.current).kek;
    } catch (e) {
      throw new ToolRefusal((e as Error).message);
    }
    return {
      tool: this.name,
      steps: [
        `rewrap every data key and digest key of the log ${r.db ?? "(the default log)"} from operator key ${from} to ${r.to === undefined ? `a new key written to ${r.out}` : `the key in ${r.to}`}`,
        `after it ${from} opens nothing in the log; copies taken before (backups, free pages, the write-ahead log) still need it until destroyed; this cannot be undone`,
      ],
      resolved: { ...r, from },
    };
  },
  async run(args, ctx) {
    const authority = authorityOf(ctx, "rotating the operator key");
    const r = rotation(args, ctx);
    if (r.out !== undefined) secretFolder(dirname(r.out));
    // The rotation's event is attested as a delegated act (ADR 0060): the
    // command's log handle attests what it appends inside asAuthority.
    const out = await ctx.asAuthority(() =>
      runCli(
        [
          "operator-key",
          "rotate",
          "--operator-key",
          r.current,
          ...(r.to === undefined ? ["--out", r.out as string] : ["--to", r.to]),
          ...flag("db", r.db),
          "--as",
          authority.id,
          "--json",
        ],
        ctx,
      ),
    );
    return answerOf(this.name, out, { 0: "rotated" });
  },
};

const VERIFY_VERDICTS = { 0: "OK", 1: "FAILED", 3: "UNSIGNED" } as const;
const PROJECTION_VERDICTS = { 0: "OK", 1: "DIFFERS" } as const;

export const LOG_VERIFY: CliTool = {
  name: "engram_log_verify",
  toolset: "audit",
  example: {},
  command: "log verify",
  description:
    "Verify the log, read only: the hash chain (OK: a checkpoint kept outside, signed under the pinned key, covers the head; FAILED; UNSIGNED), or with projection its decision tables.",
  inputSchema: schema({
    db: DB_ARG,
    key: str("the operator's Ed25519 public key (PEM) to pin; without it at best UNSIGNED"),
    checkpoint: CHECKPOINT_ARG,
    projection: bool(
      "check the unchained projection (items, grants, counts, the head, the text index) against the events instead of the chain",
    ),
    segment: strs(
      "rollup or segment files engram_log_rollup or engram_log_seal wrote, segments in order: each checked alone and against the log",
    ),
  }),
  annotations: notes("Verify the log", { readOnly: true, idempotent: true }),
  authority: false,
  disclosure: {
    from: "whole",
    under: "refused",
    reason:
      "it verifies the whole chain and answers its head, size and the attestations it counts, which every actor's act moves; with projection (card GV3) it rebuilds every table a decision reads from every event and names the first table, row and column that differ, the whole log's again, so it is refused too",
  },
  async run(args, ctx) {
    // Card GV3's review, finding 5: the projection check, the same command.
    if (args.projection === true) {
      const r = await runCli(
        ["log", "verify", "--projection", "--json", ...flag("db", logArg(ctx, args))],
        ctx,
      );
      return answerOf(this.name, r, PROJECTION_VERDICTS);
    }
    const r = await runCli(
      [
        "log",
        "verify",
        "--json",
        ...flag("db", logArg(ctx, args)),
        ...flag("key", pathArg(ctx, args, "key", "key")),
        ...flags("checkpoint", pathsArg(ctx, args, "checkpoint", "artifact")),
        ...flags("segment", pathsArg(ctx, args, "segment", "artifact")),
      ],
      ctx,
    );
    return answerOf(this.name, r, VERIFY_VERDICTS);
  },
};

export const LOG_CHECKPOINT: CliTool = {
  name: "engram_log_checkpoint",
  toolset: "audit",
  example: {},
  command: "log checkpoint",
  description:
    "Checkpoint the chain head, signed with key, written to out to keep outside the log (so engram_log_verify can answer OK). Only if the log verifies.",
  inputSchema: schema({
    db: DB_ARG,
    key: str("the operator's Ed25519 private key (PEM); without it the checkpoint is unsigned"),
    checkpoint: CHECKPOINT_ARG,
    out: str("also write the checkpoint to this file, to keep outside the log"),
  }),
  annotations: notes("Checkpoint the log", {}),
  authority: true,
  disclosure: {
    from: "whole",
    under: "refused",
    reason: "a checkpoint is the whole chain's head and size, which every actor's act moves",
  },
  async run(args, ctx) {
    authorityOf(ctx, "checkpointing the log");
    const db = logArg(ctx, args);
    const key = pathArg(ctx, args, "key", "key");
    const held = pathsArg(ctx, args, "checkpoint", "artifact");
    const out = pathArg(ctx, args, "out", "out");
    // Every argument checked, then the new file claimed and held open; the
    // command prints the checkpoint and this tool writes it through the
    // claimed handle (findings E8.20-2, N2 and N3), the form `log checkpoint
    // --out` writes. The claim is released on any failure.
    const claim = out === undefined ? undefined : claimNew(out);
    try {
      const r = await runCli(
        [
          "log",
          "checkpoint",
          "--json",
          ...flag("db", db),
          ...flag("key", key),
          ...flags("checkpoint", held),
        ],
        ctx,
      );
      if (r.code !== 0) {
        claim?.release();
        return answerOf(this.name, r, { 0: "recorded" });
      }
      const cp = JSON.parse(r.out) as {
        note: string;
        key: string | null;
        signature: string | null;
      };
      claim?.write(
        `${JSON.stringify({ note: cp.note, key: cp.key, signature: cp.signature }, null, 2)}\n`,
      );
      const answer = answerOf(this.name, r, { 0: "recorded" });
      return out === undefined ? answer : { ...answer, structured: { ...answer.structured, out } };
    } catch (e) {
      claim?.release();
      throw e;
    }
  },
};

/**
 * The folder a cut's file goes to (card GV18): `out`, a new folder this tool
 * makes inside `cuts/` of the workspace's .engram folder, else `cuts/<time>`
 * there; never one that exists, so a tool never writes beside or over a file
 * it did not make. A rollup holds every actor's read events and explanation
 * rows, a segment the chain's bodies, so a folder anywhere else (the project
 * included) is refused (GV18's fifth review): `cuts/` is a protected output
 * folder (secret-places.ts), which the PreToolUse hook keeps an agent's shell
 * and file tools out of, as it keeps them out of the log. The operator's own
 * `engram log rollup --out` and `engram log seal --out` write anywhere.
 */
function cutFolderArg(
  ctx: ToolContext,
  args: Record<string, unknown>,
): { folder: string; made: readonly string[] } {
  const parent = workspaceFolder(ctx);
  const cuts = join(parent, CUTS_FOLDER);
  // Card GV52 (GV18's sixth review, point 1): a link or junction at cuts/
  // would carry the file wherever it points, outside what the hook guards,
  // while every path below it still looks inside: refused, nothing made.
  // A link is named as one; a folder that resolves elsewhere without being
  // one (a mount point, say) is named by where it resolves (fix round 2).
  // Checked before the folder is made, so a link put there between this
  // check and the CLI's write is not caught (a finding of card GV52).
  const isLink = linkAt(cuts);
  if (
    isLink ||
    (existsSync(cuts) && !samePath(canonical(cuts), join(canonical(parent), CUTS_FOLDER)))
  )
    throw new ToolRefusal(
      `the cuts folder ${cuts} ${isLink ? "is a link or junction to" : "resolves to"} ${canonical(cuts)}: a cut's file holds every actor's read events, so this tool writes it only in the cuts folder itself, never where a link carries it; remove the ${isLink ? "link" : "redirect"} (an empty folder of that name is made at the next cut)`,
    );
  const given = pathArg(ctx, args, "out", "out");
  if (given !== undefined && !within(canonical(cuts), given))
    throw new ToolRefusal(
      `out ${String(args.out)} lies outside the cuts folder (${cuts}): a cut's file holds every actor's read events and explanation rows (a segment, the chain's bodies), so this tool writes it only there, where the PreToolUse hook keeps an agent's shell and file tools out; give a new folder inside it, or no out for cuts/<time> (the operator's own engram log rollup or seal --out, in a terminal, writes anywhere)`,
    );
  const folder = given ?? checkedPath(ctx, "out", freshCuts(ctx, cuts), "out");
  return { folder, made: makeFolders(folder) };
}

/**
 * Makes `folder` and those above it that are missing, one at a time, and
 * returns the ones it made, the outermost first: one another process makes
 * meanwhile is not among them. So of two cuts given one `out` at once, one
 * made it. If that one is refused and takes it back before the other has
 * written in it, the other finds no folder and fails, its file not written and
 * the log's lock let go; once a file is in it, it is not empty and stays.
 */
export function makeFolders(folder: string): string[] {
  const missing: string[] = [];
  for (let at = folder; !existsSync(at) && dirname(at) !== at; at = dirname(at)) missing.push(at);
  const made: string[] = [];
  for (const at of missing.reverse())
    try {
      mkdirSync(at);
      made.push(at);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") {
        unmake(made);
        throw e;
      }
    }
  return made;
}

/** Whether `p` is itself a link or junction, a dangling one included. */
function linkAt(p: string): boolean {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

/** Whether two canonical paths are one, without case where the file system ignores it. */
const samePath = (a: string, b: string): boolean =>
  process.platform === "win32" || process.platform === "darwin"
    ? a.toLowerCase() === b.toLowerCase()
    : a === b;

/**
 * Takes back the folders a refused cut made (card GV52, GV18's sixth review,
 * point 4): those `made` names, the innermost first, each only while empty.
 * It walks no path of its own, so a folder the call did not make is never
 * removed, however the two are named (card GV54, item 8).
 */
export function unmake(made: readonly string[]): void {
  for (const at of made.toReversed())
    try {
      if (linkAt(at) || readdirSync(at).length > 0) return;
      rmdirSync(at);
    } catch {
      return;
    }
}

/**
 * The default folder, `cuts/<time>`, or `cuts/<time>-<n>` when a cut of the
 * same second made it already (GV18's review: two calls in one second).
 */
function freshCuts(ctx: ToolContext, cuts: string): string {
  const base = join(cuts, stamp(ctx.io.now()));
  let folder = base;
  for (let n = 2; existsSync(folder); n++) folder = `${base}-${n}`;
  return folder;
}

const CUT_ENTRIES_ARG = str(
  "entries one file holds at most, 2 to 50000 (default 50000); a longer range makes several files",
);

const CUT_OUT_ARG = str(
  "a new folder inside cuts/ of the workspace's .engram folder, the only place a cut is written (default cuts/<time>)",
);

/** Runs `engram log rollup` or `engram log seal` with the tool's arguments (card GV18). */
async function cutTool(
  tool: CliTool,
  command: "rollup" | "seal",
  args: Record<string, unknown>,
  ctx: ToolContext,
) {
  authorityOf(ctx, command === "rollup" ? "rolling up the log's read events" : "sealing a segment");
  const db = logArg(ctx, args);
  const key = checkedPath(ctx, "key", args.key as string, "key");
  const held = pathsArg(ctx, args, "checkpoint", "artifact");
  const { folder, made } = cutFolderArg(ctx, args);
  let r: Awaited<ReturnType<typeof runCli>>;
  try {
    r = await runCli(
      [
        "log",
        command,
        "--json",
        ...flag("db", db),
        "--key",
        key,
        "--out",
        folder,
        ...(command === "rollup"
          ? flag("through", args.through as string | undefined)
          : policyFlag(ctx)),
        ...flag("entries", args.entries as string | undefined),
        ...flags("checkpoint", held),
      ],
      ctx,
    );
  } catch (e) {
    unmake(made);
    throw e;
  }
  const answer = answerOf(tool.name, r, { 0: command === "rollup" ? "rolled up" : "sealed" });
  // Every file the run wrote (card GV68), in order: also of a run that failed
  // after some, whose files stand and are the log's cuts.
  const cuts = (jsonOf(r.out)?.cuts ?? []) as { file: string }[];
  const paths = cuts.map((c) => join(folder, c.file));
  if (!answer.ok) {
    unmake(made);
    return cuts.length === 0
      ? answer
      : { ...answer, structured: { ...answer.structured, folder, paths, cuts } };
  }
  return {
    ...answer,
    text:
      paths.length < 2
        ? answer.text
        : `${answer.text}, in ${paths.length} files (paths names each)`,
    structured: {
      ...answer.structured,
      folder,
      paths,
      ...(paths.length === 0 ? {} : { path: paths.at(-1) }),
    },
  };
}

export const LOG_ROLLUP: CliTool = {
  name: "engram_log_rollup",
  toolset: "audit",
  example: { key: "signing.pem" },
  command: "log rollup",
  description:
    "Roll up read events: the next range's bodies and explanations to compressed files (paths) signed with key; stubs keep counts.",
  inputSchema: schema(
    {
      key: str("the operator's Ed25519 private key (PEM), e.g. engram_signing_key_create's"),
      out: CUT_OUT_ARG,
      through: str("roll up to this seq (default the head)"),
      entries: CUT_ENTRIES_ARG,
      checkpoint: CHECKPOINT_ARG,
      db: DB_ARG,
    },
    ["key"],
  ),
  annotations: notes("Roll up read events", {}),
  authority: true,
  disclosure: {
    from: "whole",
    under: "refused",
    reason:
      "a rollup cuts the whole log: its range, counts, checkpoint and file move with every actor's reads",
  },
  async run(args, ctx) {
    return cutTool(this, "rollup", args, ctx);
  },
};

export const LOG_SEAL: CliTool = {
  name: "engram_log_seal",
  toolset: "audit",
  example: { key: "signing.pem" },
  command: "log seal",
  description:
    "Shred only: copy the chain since the last segment to compressed files (paths) signed with key; refused on unsealed content.",
  inputSchema: schema(
    {
      key: str("the operator's Ed25519 private key (PEM)"),
      out: CUT_OUT_ARG,
      entries: CUT_ENTRIES_ARG,
      checkpoint: CHECKPOINT_ARG,
      db: DB_ARG,
    },
    ["key"],
  ),
  annotations: notes("Seal a content segment", {}),
  authority: true,
  disclosure: {
    from: "whole",
    under: "refused",
    reason: "a segment copies the whole chain since the last one, which every actor's act moves",
  },
  async run(args, ctx) {
    return cutTool(this, "seal", args, ctx);
  },
};

export const LOG_REBUILD: CliTool = {
  name: "engram_log_rebuild",
  toolset: "audit",
  example: {},
  command: "log rebuild",
  description:
    "Rebuild the projection in place: the latest snapshot the chain vouches for and the events after it, or every event (full).",
  inputSchema: schema({
    db: DB_ARG,
    full: bool("replay every event, loading no snapshot"),
    fast: bool("skip walking the chain before the snapshot"),
  }),
  annotations: notes("Rebuild the projection", { idempotent: true }),
  authority: true,
  disclosure: {
    from: "whole",
    under: "refused",
    reason:
      "a rebuild recomputes the whole projection and answers the snapshot it loaded and the events replayed, which every actor's act moves",
  },
  async run(args, ctx) {
    authorityOf(ctx, "rebuilding the log's projection");
    const r = await runCli(
      [
        "log",
        "rebuild",
        "--json",
        ...flag("db", logArg(ctx, args)),
        ...policyFlag(ctx),
        ...(args.full === true ? ["--full"] : []),
        ...(args.fast === true ? ["--fast"] : []),
      ],
      ctx,
    );
    return answerOf(this.name, r, { 0: "rebuilt" });
  },
};

export const AUDIT_VERIFY: CliTool = {
  name: "engram_audit_verify",
  toolset: "audit",
  example: { report: "audit.json" },
  command: "audit verify",
  description:
    "Check a signed audit report against the log, recomputing its counts: OK, FAILED (the check named) or UNSIGNED (no key pinned). viewer self (default) for engram_audit_export's own report, whole_log for the whole log's.",
  inputSchema: schema(
    {
      report: str("the signed report file"),
      key: str("the operator's Ed25519 public key (PEM) to pin"),
      viewer: {
        type: "string",
        description: "self (default) or whole_log",
        enum: ["self", "whole_log"],
      },
      checkpoint: CHECKPOINT_ARG,
      db: DB_ARG,
    },
    ["report"],
  ),
  annotations: notes("Verify an audit report", { readOnly: true, idempotent: true }),
  authority: false,
  disclosure: {
    from: "whole",
    under: "refused",
    reason:
      "it verifies the whole chain and recomputes the report's counts to its head, so its verdict and notes move with every actor's act",
  },
  async run(args, ctx) {
    const self = ctx.content;
    const viewer =
      args.viewer === "whole_log"
        ? []
        : ["--as", self.id, "--level", self.level, ...flags("member", self.memberships)];
    const r = await runCli(
      [
        "audit",
        "verify",
        "--json",
        "--report",
        checkedPath(ctx, "report", args.report as string, "artifact"),
        ...flag("key", pathArg(ctx, args, "key", "key")),
        ...flags("checkpoint", pathsArg(ctx, args, "checkpoint", "artifact")),
        ...flag("db", logArg(ctx, args)),
        ...policyFlag(ctx),
        ...viewer,
      ],
      ctx,
    );
    return answerOf(this.name, r, VERIFY_VERDICTS);
  },
};

export const AUDIT_ROPA: CliTool = {
  name: "engram_audit_ropa",
  toolset: "audit",
  example: {},
  command: "audit ropa",
  description:
    "GDPR Article 30(1)'s record per scope level, as far as the policy states it (subjects, categories, recipients, time limits, erasure, measures); counts adds items per level. Never content.",
  inputSchema: schema({
    counts: bool("also count each level's items in the log, by class and status"),
    db: DB_ARG,
  }),
  annotations: notes("Record of processing", { readOnly: true, idempotent: true }),
  authority: false,
  disclosure: {
    from: "whole",
    under: "stripped",
    reason:
      "its counts are each level's items in the whole log by class and status; under the option it answers the policy's fields alone, with no counts",
  },
  async run(args, ctx) {
    const wanted = args.counts === true || args.db !== undefined;
    if (wanted && ctx.launch.noninterference === true) {
      const r = await runCli(["audit", "ropa", "--json", ...policyFlag(ctx)], ctx);
      const answer = answerOf(this.name, r, { 0: "printed" });
      return answer.ok
        ? {
            ...answer,
            text: `${answer.text}; the counts are the whole log's, so --noninterference answers the policy's fields alone`,
            structured: { ...answer.structured, counts_stripped: true },
          }
        : answer;
    }
    const db = wanted ? logArg(ctx, args) : undefined;
    const counted = wanted
      ? ["--db", db ?? ctx.io.env.ENGRAM_DB_URL ?? join(ctx.io.home, ".engram", "engram.db")]
      : [];
    const r = await runCli(["audit", "ropa", "--json", ...policyFlag(ctx), ...counted], ctx);
    return answerOf(this.name, r, { 0: "printed" });
  },
};

export const VERIFY_RECEIPT: CliTool = {
  name: "engram_verify_receipt",
  toolset: "audit",
  example: { receipt: "receipt.json" },
  command: "verify-receipt",
  description:
    "Check a signed erasure receipt against the log and this server's store, read only: valid (every check agreed), invalid (the failed check named) or unchecked (one could not run or found residue, named).",
  inputSchema: schema(
    {
      receipt: str("the signed receipt file memory_erase wrote"),
      key: strs("trusted Ed25519 public keys (PEM): after a rotation the old and the new"),
      checkpoint: CHECKPOINT_ARG,
      db: DB_ARG,
    },
    ["receipt"],
  ),
  annotations: notes("Verify an erasure receipt", { readOnly: true, idempotent: true }),
  authority: false,
  disclosure: {
    from: "whole",
    under: "refused",
    reason:
      "it rereads the whole log, its file and the store for a receipt, so its verdict tells whether others' records remain",
  },
  async run(args, ctx) {
    const r = await runCli(
      [
        "verify-receipt",
        "--json",
        "--receipt",
        checkedPath(ctx, "receipt", args.receipt as string, "artifact"),
        ...flags("key", pathsArg(ctx, args, "key", "key")),
        ...flags("checkpoint", pathsArg(ctx, args, "checkpoint", "artifact")),
        ...flag("db", logArg(ctx, args)),
        ...policyFlag(ctx),
        ...storeFlags(ctx),
      ],
      ctx,
    );
    return answerOf(this.name, r, { 0: "valid", 1: "invalid", 3: "unchecked" });
  },
};

export const HOOK_INSTALL: CliTool = {
  name: "engram_hook_install",
  toolset: "machine",
  example: { harness: "claude-code" },
  command: "hook install",
  description:
    "Install Engram's PreToolUse hook in claude-code's or codex's project settings (user: the user's): it blocks shell and file tools touching a store, the log, keys or harness config. Idempotent.",
  inputSchema: schema(
    {
      harness: {
        type: "string",
        description: "claude-code or codex",
        enum: ["claude-code", "codex"],
      },
      user: bool("install into the user's settings, not the project's"),
    },
    ["harness"],
  ),
  annotations: notes("Install the hook", { idempotent: true }),
  authority: true,
  disclosure: {
    from: "own",
    reason: "it writes this project's (or this user's) harness settings and answers what it wrote",
  },
  async run(args, ctx) {
    authorityOf(ctx, "installing the hook");
    const r = await runCli(
      [
        "hook",
        "install",
        args.harness as string,
        "--project",
        ctx.io.cwd,
        ...(args.user === true ? ["--user"] : []),
        ...(ctx.launch.server === undefined
          ? [...flag("db", ctx.launch.db), ...policyFlag(ctx), ...flag("root", ctx.launch.root)]
          : ["--server", ctx.launch.server]),
      ],
      ctx,
    );
    if (r.code !== 0) return answerOf(this.name, r);
    return {
      ok: true,
      text: `${this.name}: ${r.out.trim()}`,
      structured: { harness: args.harness, user: args.user === true },
    };
  },
};

export const SIGNING_KEY_CREATE: CliTool = {
  name: "engram_signing_key_create",
  toolset: "keys",
  example: {},
  command:
    "none: the CLI takes the operator's Ed25519 key from their own tooling (--key <private.pem>); an agent has none, so this tool makes one",
  description:
    "Create an Ed25519 key pair for checkpoints, cuts, reports and receipts: private key to an owner-only file, public beside it; answers paths, never the private key.",
  inputSchema: schema({
    out: str(
      `the private key file, which must not exist (default ${KEY_FOLDER}/signing-<time>.pem in the home folder); the public key goes to the same name with .pub.pem`,
    ),
  }),
  annotations: notes("Create a signing key", {}),
  authority: true,
  disclosure: {
    from: "own",
    reason: "a new key pair of the operator's; it answers the two paths and the public key",
  },
  async run(args, ctx) {
    authorityOf(ctx, "creating a signing key");
    const priv =
      pathArg(ctx, args, "out", "secret") ??
      checkedPath(
        ctx,
        "out",
        join(ctx.io.home, KEY_FOLDER, `signing-${stamp(ctx.io.now())}.pem`),
        "secret",
      );
    const pub = checkedPath(ctx, "out", priv.replace(/(\.pem)?$/, ".pub.pem"), "secret");
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    writeSecret(priv, privateKey.export({ type: "pkcs8", format: "pem" }).toString());
    const publicPem = publicKey.export({ type: "spki", format: "pem" }).toString();
    writeFileSync(pub, publicPem, { flag: "wx" });
    const spki = publicKeyText(publicPem);
    return {
      ok: true,
      text: `${this.name}: private key in ${priv} (owner only), public key in ${pub}`,
      structured: {
        verdict: "created",
        private_key_file: priv,
        public_key_file: pub,
        public_key: spki,
      },
    };
  },
};

/** The local tools, in the order an agent's listing shows them. */
export const LOCAL_TOOLS: readonly CliTool[] = [
  DOCTOR,
  DISCOVER,
  KEY_CREATE,
  KEY_LIST,
  KEY_REVOKE,
  OPERATOR_KEY_CREATE,
  OPERATOR_KEY_ROTATE,
  SIGNING_KEY_CREATE,
  LOG_VERIFY,
  LOG_CHECKPOINT,
  LOG_ROLLUP,
  LOG_SEAL,
  LOG_REBUILD,
  AUDIT_VERIFY,
  AUDIT_ROPA,
  VERIFY_RECEIPT,
  HOOK_INSTALL,
  GATEWAY_PROBE,
];

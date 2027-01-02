// Card TW21: `engram ingest` as two MCP tools of `engram mcp` (card E8.18's
// extraTools, as card E8.20's memory_import): engram_ingest_scan counts a
// person's sessions and exports and writes nothing; memory_ingest stages the
// person's own typed prompts through the session's client, as `engram
// ingest stage` does (../ingest.ts, `stageSources`). Through an agent, every
// staged row takes the session's own source (card TW1: an import keeps its
// importer's source), so an agent's stage is the agent's content, `model`,
// which no grant can share: only the person's own `engram ingest stage`
// makes rows the person can accept and share (ADR 0063, decisions 4 and 5).
// An agent's rows are never cached as the person's, so they never stop the
// person staging the same prompts (card TW21's review, finding 1). The
// answer says so, as memory_import's does. Each path is checked as an
// import's is (`pathsArg`, use content): inside the project, the workspace's
// .engram folder or a folder --allow-path names, never one of Engram's own
// files, the source cache included. Card TW22 adds `me` (the person's ids
// in mail, calendar and chat sources) to both, and `include_received` to
// memory_ingest, whose external rows an agent stages as its own too. Card
// TW23 (its review fix pass, finding 3): memory_ingest also takes a git
// repository (`git`, `emails`) and a saved review file (`reviews`,
// `logins`, `include_others`), each path checked as `paths` is, the same
// checks as the CLI's flags (`gitSource`, `reviewsSource`); an agent's rows
// from them are its own `model` content too.
// memory_ingest also takes `as_person` (card TW62): the person's words staged as theirs, on a plan.
import { createHash } from "node:crypto";
import {
  type Actor,
  importKind,
  type MemoryItem,
  PersonScope,
  type Policy,
  plans,
} from "@engram/core";
import type { ReaderName } from "@engram/ingest";
import { MIN_CHARS, READER_NAMES } from "../choices.ts";
import { result } from "../connect.ts";
import {
  askPersonFirst,
  authorityOf,
  type CliTool,
  pathArg,
  pathsArg,
  type ToolAnnotations,
  type ToolContext,
  ToolRefusal,
  type ToolSchema,
} from "./context.ts";

/** The readers, loaded by the first call that reads a source and not by each session's start (card GV59e2). */
const readers = () => import("../ingest.ts");

const schema = (properties: ToolSchema["properties"], required: string[] = []): ToolSchema => ({
  type: "object",
  properties,
  ...(required.length === 0 ? {} : { required }),
  additionalProperties: false,
});
const notes = (title: string, readOnly: boolean): ToolAnnotations => ({
  title,
  readOnlyHint: readOnly,
  destructiveHint: false,
  idempotentHint: readOnly,
  openWorldHint: false,
});
const PATHS = {
  type: "array" as const,
  description:
    "session files, folders or export ZIPs (Claude Code, Codex, pi, ChatGPT, Claude), mailboxes, messages, calendars, Slack, Telegram, WhatsApp, LINE or Signal exports",
  items: { type: "string" as const },
};
const FORMAT = {
  type: "string" as const,
  description: "read only this format (default each file's shape decides)",
  enum: [...READER_NAMES],
};
const ME = {
  type: "array" as const,
  description:
    "the ids a mail, calendar or chat source names the person by: an address, a Slack member id, a display name",
  items: { type: "string" as const },
};
const meArg = async (args: Record<string, unknown>) =>
  (await readers()).identityOf(
    Array.isArray(args.me) ? args.me.filter((m): m is string => typeof m === "string") : [],
  );

export const INGEST_SCAN: CliTool = {
  name: "engram_ingest_scan",
  disclosure: {
    from: "own",
    reason:
      "it reads session files and exports the caller names, in folders the launch admits, and GET /policy; nothing the log holds",
  },
  toolset: "data",
  example: { paths: ["sessions"] },
  command: "ingest scan",
  description:
    "Count records in agent sessions and chat exports by source and kind, and the person's typed prompts. Writes nothing; an unknown version is refused.",
  inputSchema: schema({ paths: PATHS, format: FORMAT, me: ME }, ["paths"]),
  annotations: notes("Scan sessions and exports", true),
  authority: false,
  async run(args, ctx) {
    const paths = pathsArg(ctx, args, "paths", "content");
    if (paths.length === 0) throw new ToolRefusal("give paths: at least one file or folder");
    const { scanLines, scanSources } = await readers();
    const report = await scanSources(
      paths,
      ctx.io.cwd,
      { home: ctx.io.home, env: ctx.io.env },
      ctx.io.now(),
      args.format as ReaderName | undefined,
      await meArg(args),
    );
    return {
      ok: true,
      text: scanLines(report).join("\n"),
      structured: { ...report },
      words: true,
    };
  },
};

/** The stage a memory_ingest call asks for, its arguments checked as `engram ingest stage` checks its flags. */
async function stageInput(args: Record<string, unknown>, ctx: ToolContext) {
  const paths = pathsArg(ctx, args, "paths", "content");
  // Card TW23's sources, each path checked as `paths` is (the review fix pass, finding 3).
  const repo = pathArg(ctx, args, "git", "content");
  const file = pathArg(ctx, args, "reviews", "content");
  if (paths.length === 0 && repo === undefined && file === undefined)
    throw new ToolRefusal("give paths (at least one file or folder), git or reviews");
  if (args.emails !== undefined && repo === undefined)
    throw new ToolRefusal("emails names whose commits are the person's; give git");
  if ((args.logins !== undefined || args.include_others === true) && file === undefined)
    throw new ToolRefusal("logins and include_others go with reviews; give reviews");
  const { CONFIDENCE, gitSource, reviewsSource } = await readers();
  const git =
    repo === undefined
      ? undefined
      : gitSource(repo, args.emails as string[] | undefined, ctx.io.cwd, "emails");
  const reviews =
    file === undefined
      ? undefined
      : reviewsSource(
          file,
          args.logins as string[] | undefined,
          args.include_others === true,
          "logins",
        );
  const minChars = (args.min_chars as number | undefined) ?? MIN_CHARS;
  if (!Number.isInteger(minChars)) throw new ToolRefusal("min_chars must be a whole number");
  const since = args.since as string | undefined;
  if (since !== undefined && Number.isNaN(Date.parse(since)))
    throw new ToolRefusal("since must be an ISO 8601 time");
  if (!PersonScope.safeParse(ctx.content.id).success)
    throw new ToolRefusal(
      `${ctx.content.id} is not a person scope: staged prompts go to the person's own scope`,
    );
  const { policy } = result(await ctx.client.GET("/api/v1/policy")) as { policy: Policy };
  return {
    paths,
    cwd: ctx.io.cwd,
    format: args.format as ReaderName | undefined,
    scope: ctx.content.id,
    harness: { home: ctx.io.home, env: ctx.io.env },
    since: since === undefined ? undefined : new Date(since).toISOString(),
    minChars,
    confidence: CONFIDENCE,
    allowOutside: args.allow_outside === true,
    dryRun: args.dry_run === true,
    identity: await meArg(args),
    includeReceived: args.include_received === true,
    // An agent's rows are its own: never cached as the person's.
    cache: undefined,
    policy,
    newId: ctx.io.newId,
    now: ctx.io.now,
    ...(git === undefined ? {} : { git }),
    ...(reviews === undefined ? {} : { reviews }),
  };
}

/**
 * The plan of a stage as the person's own (card TW62), in core's words
 * (plans.import): how many rows a dry run of the same stage would write, the
 * sources by the sha256 of their paths, and the import actor.
 */
async function ingestPlan(args: Record<string, unknown>, ctx: ToolContext): Promise<string> {
  const person = authorityOf(ctx, "staging as your person's own");
  const input = await stageInput(args, ctx);
  const { stageSources } = await readers();
  const dry = await stageSources(
    ctx.client,
    { ...person, source: "user" },
    { ...input, dryRun: true },
  );
  const sources = createHash("sha256")
    .update(JSON.stringify([...input.paths].sort()))
    .digest("hex");
  return plans.import(person.id, dry.staged, `the staged sources sha256:${sources}`);
}

export const INGEST_STAGE: CliTool = {
  name: "memory_ingest",
  disclosure: {
    from: "route",
    reason:
      "the caller's own prompts from files it names, each one POST /items/import; it answers the routes' decisions",
  },
  toolset: "data",
  example: { paths: ["sessions"] },
  command: "ingest stage",
  description:
    "Stage the person's words from sessions, exports, mail, git or reviews as candidates: your own content (model), never grantable, unless as_person stages them as theirs.",
  inputSchema: schema({
    paths: PATHS,
    format: FORMAT,
    since: {
      type: "string",
      description: "only records written at or after this time (ISO 8601)",
    },
    min_chars: {
      type: "number",
      description: `the shortest prompt staged (default ${MIN_CHARS})`,
      minimum: 1,
    },
    dry_run: { type: "boolean", description: "only list what would be staged" },
    allow_outside: {
      type: "boolean",
      description: "also stage session files outside the harnesses' own folders",
    },
    git: {
      type: "string",
      description:
        "a git repository: the person's commit messages, and counts of their commits per folder and year; no file content",
    },
    emails: {
      type: "array",
      description: "git: the person's author addresses (default the repository's user.email)",
      items: { type: "string" },
    },
    reviews: {
      type: "string",
      description: "a file of review comments saved from gh api's JSON output",
    },
    logins: {
      type: "array",
      description: "reviews: the person's GitHub logins; required with reviews",
      items: { type: "string" },
    },
    include_others: {
      type: "boolean",
      description: "reviews: also offer colleagues' comments, as external",
    },
    me: ME,
    include_received: {
      type: "boolean",
      description:
        "also stage what others wrote in mail, calendar and chat sources, as external (never grantable)",
    },
    as_person: {
      type: "boolean",
      description:
        "stage the person's words as their own (import), as `engram ingest stage` does, when they ask: a plan first, a notice to them until seen",
    },
  }),
  annotations: notes("Stage own prompts", false),
  authority: false,
  // Card TW22's review fix pass: staging what others wrote needs their
  // consent, which Engram cannot check, so it takes a confirm token whose
  // plan says so (the CLI asks on stdin); card TW62: a stage as the person
  // takes one whose plan is core's words. A dry run needs none.
  async plan(args, ctx) {
    if (args.dry_run === true) return undefined;
    if (args.include_received !== true && args.as_person !== true) return undefined;
    const steps = args.as_person === true ? [await ingestPlan(args, ctx)] : [];
    if (args.include_received === true)
      steps.push(
        "stage what other people wrote in these mail, calendar and chat sources as external rows, which no grant may name",
        "you confirm, for the person, that they may record those words: their consent, which Engram cannot check",
        "the gate decides each row; every shipped policy but medium-trust denies an external row in a person scope",
      );
    const paths = pathsArg(ctx, args, "paths", "content");
    return {
      tool: "memory_ingest",
      steps,
      resolved: {
        paths,
        me: (await meArg(args)).ids,
        ...(args.include_received === true ? { include_received: true } : {}),
        ...(args.as_person === true ? { as_person: true } : {}),
      },
    };
  },
  async run(args, ctx) {
    // Card TW62: the person's words staged as their own, the rows recorded as
    // `engram ingest stage` records them, each named as this session's act.
    if (args.as_person === true && args.dry_run !== true) {
      const person = authorityOf(ctx, "staging as your person's own");
      const plan = await ingestPlan(args, ctx);
      const asked = await askPersonFirst(
        ctx,
        "stage your own words from your sessions as your own",
      );
      if (asked === null)
        return {
          ok: true,
          text: `${this.name}: your person declined the staging when the client asked them; nothing was staged`,
          structured: { outcome: "declined" },
        };
      const send = async (_actor: Actor, item: MemoryItem) =>
        result(
          await ctx.asAuthority(() =>
            ctx.authorityClient.POST("/api/v1/items/import", {
              body: { actor: person, item, plan, ...asked },
            }),
          ),
        );
      const report = await (await readers()).stageSources(
        ctx.client,
        { ...person, source: "user" },
        {
          ...(await stageInput(args, ctx)),
          dryRun: false,
          send,
        },
      );
      const bad = report.denied > 0 || report.refused.length > 0 || report.skipped.outside > 0;
      return {
        ok: !bad,
        ...(bad ? { outcome: report.denied > 0 ? ("deny" as const) : ("invalid" as const) } : {}),
        text: `${this.name}: ${report.staged} staged as candidates by ${report.actor}, ${report.denied} denied, ${report.refused.length} sources refused, ${report.skipped.outside} prompts outside the harness folders; recorded as ${person.id}'s own (import), each your act for them under delegated authority, a notice to them until seen`,
        structured: { ...report, plan },
      };
    }
    // The session's own source; a content actor naming none fails closed as
    // model, as core's importKind reads it (review of card TW1).
    const importer = { ...ctx.content, source: ctx.content.source ?? "model" };
    const input = await stageInput(args, ctx);
    const { policy } = input;
    const report = await (await readers()).stageSources(ctx.client, importer, input);
    const own = importKind("import", importer.source);
    const note =
      own === "import"
        ? ""
        : `\nrows you stage are your own content (source ${own}), which cannot be granted to anyone; to stage a person's own words as theirs, when they ask, call memory_ingest again with as_person`;
    const bad = report.denied > 0 || report.refused.length > 0 || report.skipped.outside > 0;
    const external =
      report.external_denied > 0
        ? `\n${report.external_denied} rows of others' words (kind external) denied by the gate: the policy ${policy.id} admits no external row in a person scope, as no shipped policy but medium-trust does`
        : "";
    return {
      ok: !bad,
      ...(bad ? { outcome: report.denied > 0 ? ("deny" as const) : ("invalid" as const) } : {}),
      text: `${this.name}: ${report.staged} ${report.dry_run ? "would be staged" : `staged as candidates by ${report.actor}`}, ${report.denied} denied, ${report.refused.length} sources refused, ${report.skipped.outside} prompts outside the harness folders${note}${external}`,
      structured: { ...report },
    };
  },
};

export const INGEST_TOOLS: readonly CliTool[] = [INGEST_SCAN, INGEST_STAGE];

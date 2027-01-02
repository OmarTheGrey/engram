// Card E8.20: `engram_install`, card E8.19's installer (ADR 0061) as an MCP
// tool, through the very functions `engram mcp install` runs (requestOf and
// installEngram). It is pinned to the session's own launch: the entry it
// writes launches `engram mcp` as this session's actor (its id, level and
// memberships), under this session's authority, toolsets and --allow-path
// folders, over this session's workspace or server. No argument can change
// any of them (the schema has none; E8.19's finding that an install must not
// be steered to another actor): the agent chooses only the harness, the
// user's files instead of the project's, the skill, the rules, the hook, and
// a print-only run. Writing a harness's config is an operator's act, made as
// the authority actor; a call that writes takes a confirm token whose plan
// lists every file it would write, from a print-only run of the same request.
import { HARNESS_ALIASES, MCP_HARNESSES } from "../choices.ts";
import type { InstallHost, InstallReport, InstallRequest } from "../mcp-install.ts";
import {
  authorityOf,
  type CliTool,
  type ToolContext,
  type ToolPlan,
  ToolRefusal,
  type ToolSchema,
} from "./context.ts";

const schema: ToolSchema = {
  type: "object",
  properties: {
    harness: {
      type: "string",
      description: "the harness to install into",
      enum: [...MCP_HARNESSES, ...Object.keys(HARNESS_ALIASES)],
    },
    user: { type: "boolean", description: "the user's files instead of this project's" },
    print: {
      type: "boolean",
      description: "write nothing; answer the entry and where it would go",
    },
    no_skill: { type: "boolean", description: "leave out the Engram skill" },
    no_rules: { type: "boolean", description: "leave out the always-loaded rules" },
    hook: { type: "boolean", description: "claude-code and codex: also the PreToolUse hook" },
  },
  required: ["harness"],
  additionalProperties: false,
};

/**
 * The `engram mcp install` arguments of this call: the harness and the
 * agent's choices, then this session's own launch, which no argument names.
 */
export function installArgs(args: Record<string, unknown>, ctx: ToolContext): string[] {
  const actor = ctx.content;
  const f = ctx.launch;
  const pair = (flag: string, value: string | undefined) =>
    value === undefined ? [] : [`--${flag}`, value];
  return [
    args.harness as string,
    "--project",
    ctx.io.cwd,
    ...(args.user === true ? ["--user"] : []),
    ...(args.print === true ? ["--print"] : []),
    ...(args.no_skill === true ? ["--no-skill"] : []),
    ...(args.no_rules === true ? ["--no-rules"] : []),
    ...(args.hook === true ? ["--hook"] : []),
    "--as",
    actor.id,
    "--level",
    actor.level,
    ...actor.memberships.flatMap((m) => ["--member", m]),
    // The session's own authority: under --authority model the entry keeps it.
    ...(ctx.authority === undefined ? ["--authority", "model"] : []),
    ...pair("toolsets", f.toolsets === undefined ? undefined : f.toolsets.join(",")),
    ...ctx.allowPaths.flatMap((p) => ["--allow-path", p]),
    ...(f.server === undefined
      ? [
          ...pair("db", f.db),
          ...pair("policy", f.policy),
          ...pair("store", f.store),
          ...pair("root", f.root),
          ...pair("owner", f.owner),
          ...pair("import-valid-from", f.importValidFrom),
        ]
      : ["--server", f.server]),
  ];
}

/** The word a plan says for each change (the review's N5: a skill file taken out is "remove"). */
const VERB: Readonly<Record<string, string>> = {
  created: "create",
  updated: "update",
  removed: "remove",
};

const hostOf = (ctx: ToolContext): InstallHost => ({
  home: ctx.io.home,
  cwd: ctx.io.cwd,
  env: ctx.io.env,
  platform: process.platform,
});

/** The installer's run of this call, `print` forced when asked; a refusal said, nothing written. */
async function install(
  args: Record<string, unknown>,
  ctx: ToolContext,
  print: boolean,
): Promise<InstallReport> {
  // Loaded by the call and not by each session's start (card GV59e2).
  const { InstallRefusal, installEngram, requestOf } = await import("../mcp-install.ts");
  const words = installArgs(print ? { ...args, print: true } : args, ctx);
  let req: InstallRequest;
  try {
    req = requestOf(words, ctx.io).req;
  } catch (e) {
    throw new ToolRefusal((e as Error).message);
  }
  try {
    return installEngram(req, hostOf(ctx));
  } catch (e) {
    if (e instanceof InstallRefusal) throw new ToolRefusal(`${e.message}; nothing was written`);
    throw e;
  }
}

export const INSTALL: CliTool = {
  name: "engram_install",
  disclosure: {
    from: "own",
    reason:
      "it writes the harness's own configuration for this project or user and answers what it wrote",
  },
  toolset: "machine",
  example: { harness: "claude-code", print: true },
  command: "mcp install",
  description:
    "Install Engram into an agent harness (its MCP entry, the skill, the rules, optionally the hook), as this session's own actor and workspace, which no argument changes. print answers the entry and files without writing. Writing takes a confirm token whose plan lists every file.",
  inputSchema: schema,
  annotations: {
    title: "Install into a harness",
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  authority: true,
  async plan(args, ctx): Promise<ToolPlan | undefined> {
    // A print-only run writes nothing, so it takes no token.
    if (args.print === true) return undefined;
    authorityOf(ctx, "installing into a harness");
    const seen = await install(args, ctx, true);
    const writes = seen.changes.filter((c) => c.action !== "unchanged" && c.action !== "printed");
    return {
      tool: this.name,
      steps: [
        `install Engram into ${seen.harness} as ${seen.actors.principal} (content source model, governance ${seen.actors.governance.source}), this session's own launch`,
        ...(writes.length === 0
          ? ["write nothing: every file already holds what the install would write"]
          : writes.map(
              (c) =>
                `${VERB[c.action] ?? c.action} ${c.file} (${c.role})${c.backup === undefined ? "" : `, backed up first to ${c.backup}`}`,
            )),
        ...seen.notes.map((n) => `note: ${n}`),
      ],
      resolved: {
        args: installArgs(args, ctx),
        files: writes.map((c) => c.file),
        backups: writes.flatMap((c) => (c.backup === undefined ? [] : [c.backup])),
      },
    };
  },
  async run(args, ctx) {
    if (args.print !== true) authorityOf(ctx, "installing into a harness");
    const report = await install(args, ctx, args.print === true);
    const written = report.changes.filter(
      (c) => c.action === "created" || c.action === "updated" || c.action === "removed",
    );
    return {
      ok: true,
      text: `${this.name}: ${report.printed ? "print only, nothing written" : `${written.length} file${written.length === 1 ? "" : "s"} written`} for ${report.harness}, as ${report.actors.principal}`,
      structured: {
        harness: report.harness,
        printed: report.printed,
        config_file: report.configFile ?? null,
        skill_dir: report.skillDir ?? null,
        changes: report.changes,
        notes: report.notes,
        actors: report.actors,
        snippet: report.snippet,
      },
    };
  },
};

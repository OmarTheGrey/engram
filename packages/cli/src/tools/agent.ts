// Card E8.20, Phase B: the CLI's tools as the agent profile's extra tools
// (ADR 0060 decision 12). Each CliTool becomes one AgentTool, bound to the
// launch of `engram mcp` (its Io, its workspace flags, its --allow-path
// folders): the agent profile's dispatch checks its arguments against its
// schema, makes an irreversible act two calls with a ConfirmTokens token
// bound to the plan, and appends the `next:` line of an error's outcome; the
// session gives both actors, both clients and asAuthority. Every answer's
// structured content is passed through `withheld`, so no item content leaves
// outside the memory tag.
import {
  type ToolContext as AgentContext,
  type AgentTool,
  answered,
  errorResult,
  type ToolResult,
  withheld,
} from "@engram/mcp";
import type { Io } from "../run.ts";
import {
  type CliTool,
  type LaunchFlags,
  planTool,
  runTool,
  type ToolContext,
  type ToolPlan,
} from "./context.ts";
import { CLI_TOOLS } from "./index.ts";

/** What a launch of `engram mcp` binds the tools to. */
export interface McpLaunch {
  io: Io;
  flags: LaunchFlags;
  /** The folders --allow-path named, as given (resolved against the project when checked). */
  allowPaths: readonly string[];
}

/** The tool context of one call: the launch's Io and flags, and the session's actors and clients. */
export function toolContext(launch: McpLaunch, ctx: AgentContext): ToolContext {
  return {
    io: launch.io,
    launch: launch.flags,
    client: ctx.client,
    authorityClient: ctx.authorityClient,
    asAuthority: ctx.asAuthority,
    content: ctx.content,
    // Under --authority model the session's authority is its content actor:
    // an act the plane decides is then the plane's deny, and an operator's
    // act with no plane decision is refused (authorityOf).
    authority: ctx.delegated ? ctx.authority : undefined,
    allowPaths: launch.allowPaths,
    // Card TW62: a person act asks the person in the client where it can.
    ...(ctx.ask === undefined ? {} : { ask: ctx.ask.bind(ctx) }),
    // Card GV50's review: what the plan bound, as the confirm step showed it.
    ...(ctx.confirmed === undefined ? {} : { confirmed: ctx.confirmed }),
    say: ctx.say,
  };
}

/** A plan as the confirm step shows it: one line per step, then the arguments it will run with. */
export const planText = (plan: ToolPlan) =>
  `${plan.steps.join("; ")} (resolved: ${JSON.stringify(plan.resolved)})`;

/**
 * What a CLI tool's words say that its fields do not, as an answer in data
 * carries it (card GV59e2): the `summary`, which is left out when it only
 * names the tool and its verdict, and the `next` step.
 */
function headline(name: string, text: string, structured: Record<string, unknown>) {
  const said = text.startsWith(`${name}: `) ? text.slice(name.length + 2) : text;
  const lines = said.split("\n");
  const next = lines.filter((l) => l.startsWith("next: ")).map((l) => l.slice("next: ".length));
  const summary = lines.filter((l) => !l.startsWith("next: ")).join("\n");
  return {
    ...(summary === structured.verdict ? {} : { summary }),
    ...(next.length === 0 ? {} : { next: next.join("; ") }),
  };
}

/** One CliTool as an agent-profile tool. */
export function agentToolOf(tool: CliTool, launch: McpLaunch): AgentTool {
  const { title, ...hints } = tool.annotations;
  return {
    name: tool.name,
    title,
    description: tool.description,
    // TypeBox checks plain JSON Schema, which every CliTool's schema is; an
    // irreversible act also takes the confirm token its plan was answered
    // with, which the dispatch spends and strips before the run.
    parameters: (tool.plan === undefined
      ? tool.inputSchema
      : {
          ...tool.inputSchema,
          properties: {
            ...tool.inputSchema.properties,
            confirm: { type: "string" },
          },
        }) as unknown as AgentTool["parameters"],
    annotations: hints,
    toolset: tool.toolset,
    acts: tool.authority ? "authority" : "content",
    example: tool.example,
    ...(tool.verifiedOnly === true ? { verifiedOnly: true as const } : {}),
    ...(tool.plan === undefined
      ? {}
      : {
          // A plan that cannot be made (another principal's key, a missing
          // current key) is thrown: the dispatch answers it as an error and
          // nothing is done, since no token was issued.
          confirm: async (args: Record<string, unknown>, ctx: AgentContext) => {
            const plan = await planTool(tool, args, toolContext(launch, ctx));
            // No plan: this call changes nothing for good (a print-only install).
            if (plan === undefined) return undefined;
            // A plan that rests on more than the arguments binds it into the
            // token (card GV50's review): a token whose plan moved is refused.
            return plan.bound === undefined
              ? planText(plan)
              : { text: planText(plan), bound: plan.bound };
          },
        }),
    async run(args, ctx): Promise<ToolResult> {
      const answer = await runTool(tool, args, toolContext(launch, ctx));
      const structured = withheld(answer.structured) as Record<string, unknown>;
      if (answer.ok)
        return answer.words === true
          ? { text: answer.text, structured }
          : answered({ ...headline(tool.name, answer.text, structured), ...structured });
      const outcome = answer.outcome ?? "invalid";
      return errorResult(
        outcome,
        answer.text,
        {
          ...(outcome === "invalid" ? { example: tool.example } : {}),
          reads: tool.annotations.readOnlyHint,
          ...(answer.next === undefined ? {} : { line: answer.next }),
        },
        structured,
      );
    },
  };
}

/** Every CLI tool bound to `launch`, in the listing's order. */
export const cliAgentTools = (launch: McpLaunch): AgentTool[] =>
  CLI_TOOLS.map((t) => agentToolOf(t, launch));

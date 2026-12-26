// Card GV36: engram_gateway_probe, one question through a running gateway as
// this session's actor. It tells an agent whether a question it could ask
// through an OpenAI client is guarded, in which mode, what was released and
// how long it took; never what the model said, and nothing at all when the
// gateway guarded the question as someone else.
//
// Where it may send. The call carries the session's credential
// (ENGRAM_TOKEN), and the URL may come from the agent, so it goes only to
// loopback, or to the one gateway the operator named in ENGRAM_GATEWAY_URL.
import { GATEWAY_PORT, isLoopbackUrl, MODES, type Mode, probeGateway } from "@engram/gateway";
import { TOKEN_ENV } from "../connect.ts";
import { type CliTool, ToolRefusal } from "./context.ts";

/** The variable naming the running gateway the probe asks when no URL is given. */
export const GATEWAY_URL_ENV = "ENGRAM_GATEWAY_URL";

function gatewayUrl(given: string | undefined, named: string | undefined): string {
  const spec = given ?? named ?? `http://127.0.0.1:${GATEWAY_PORT}`;
  let url: URL;
  try {
    url = new URL(spec);
  } catch {
    throw new ToolRefusal(`url ${spec} is not a URL such as http://127.0.0.1:${GATEWAY_PORT}`);
  }
  const operators = named !== undefined && URL.canParse(named) ? new URL(named) : undefined;
  if (!isLoopbackUrl(url) && url.origin !== operators?.origin)
    throw new ToolRefusal(
      `url ${url.origin} is neither on loopback nor the gateway ${GATEWAY_URL_ENV} names: this session's credential is sent only to those`,
      "deny",
    );
  return url.href;
}

export const GATEWAY_PROBE: CliTool = {
  name: "engram_gateway_probe",
  toolset: "machine",
  example: { question: "When does the release freeze start?", model: "local-model" },
  command:
    "none: at a terminal any OpenAI client pointed at engram gateway sends a question; an agent has none, so this tool sends one",
  description:
    "Send one question through a running engram gateway as you: its mode, how the guard ended, the released ids and the times seen; never the model's reply. Records one read and calls the upstream model once.",
  inputSchema: {
    type: "object",
    properties: {
      question: { type: "string", description: "the question, guarded as your own" },
      model: { type: "string", description: "the model the gateway's upstream is asked for" },
      url: {
        type: "string",
        description: `the gateway's URL, on loopback (default ${GATEWAY_URL_ENV}, else http://127.0.0.1:${GATEWAY_PORT})`,
      },
      audience: {
        type: "array",
        description: "who else will see the answer, by actor id: only what all may read",
        items: { type: "string" },
      },
      mode: {
        type: "string",
        description: "strict: only sentences citing released memory pass (default the gateway's)",
        enum: [...MODES],
      },
    },
    required: ["question", "model"],
    additionalProperties: false,
  },
  annotations: {
    title: "Probe the gateway",
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  authority: false,
  disclosure: {
    from: "route",
    reason:
      "it answers what POST /guard released to this session's own actor through the gateway, by id, and the times this client saw; no count of what was filtered or withheld",
  },
  async run(args, ctx) {
    const url = gatewayUrl(args.url as string | undefined, ctx.io.env[GATEWAY_URL_ENV]);
    const token = ctx.io.env[TOKEN_ENV]?.trim() || undefined;
    const send = ctx.io.fetch;
    let result: Awaited<ReturnType<typeof probeGateway>>;
    try {
      result = await probeGateway({
        url,
        token,
        expect: ctx.content.id,
        model: args.model as string,
        question: args.question as string,
        ...(args.audience === undefined ? {} : { audience: args.audience as string[] }),
        ...(args.mode === undefined ? {} : { mode: args.mode as Mode }),
        ...(send === undefined
          ? {}
          : { fetch: ((to, init) => send(new Request(to, init))) as typeof fetch }),
      });
    } catch (e) {
      throw new ToolRefusal(
        `${this.name}: ${(e as Error).message}`,
        "failure",
        `check that engram gateway runs at ${url} and, unless it runs under --insecure-loopback, that ${TOKEN_ENV} holds ${ctx.content.id}'s credential`,
      );
    }
    const n = result.released.length;
    return {
      ok: true,
      text: `${this.name}: ${result.mode}, guard ${result.guard.state}, ${n} ${n === 1 ? "item" : "items"} released to the model, ${result.complete ? "a whole reply" : "a reply cut short"} in ${Math.round(result.timings.total_ms)} ms`,
      structured: { verdict: "guarded", ...result },
    };
  },
};

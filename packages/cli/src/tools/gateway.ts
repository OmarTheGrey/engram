// Card GV36: engram_gateway_probe, one question through a running gateway as
// this session's actor. It tells an agent whether a question it could ask
// through an OpenAI client is guarded, in which mode, what was released and
// how long it took; never what the model said, and nothing at all when the
// gateway guarded the question as someone else.
//
// Where it may send. The call carries the session's credential
// (ENGRAM_TOKEN), so the agent never says where it goes: only to the gateway
// the operator named in ENGRAM_GATEWAY_URL, or with none named to the
// gateway's own port on this machine. An agent that could name any loopback
// port could listen on one and read the credential there. Whatever answers
// may repeat it, so it is taken out of all the tool says.
import type { Mode, probeGateway as Probe } from "@engram/gateway";
import { GATEWAY_MODES, GATEWAY_PORT } from "../choices.ts";
import { TOKEN_ENV } from "../connect.ts";
import { type CliTool, ToolRefusal } from "./context.ts";

/** The variable naming the running gateway the probe asks when no URL is given. */
export const GATEWAY_URL_ENV = "ENGRAM_GATEWAY_URL";

function gatewayUrl(named: string | undefined): string {
  const spec = named || `http://127.0.0.1:${GATEWAY_PORT}`;
  const url = URL.canParse(spec) ? new URL(spec) : undefined;
  if (url === undefined || !/^https?:$/.test(url.protocol))
    throw new ToolRefusal(
      `${GATEWAY_URL_ENV} is not a URL such as http://127.0.0.1:${GATEWAY_PORT}; the operator sets it for this server`,
      "failure",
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

      audience: {
        type: "array",
        description: "who else will see the answer, by actor id: only what all may read",
        items: { type: "string" },
      },
      mode: {
        type: "string",
        description: "strict: only sentences citing released memory pass (default the gateway's)",
        enum: [...GATEWAY_MODES],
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
    const url = gatewayUrl(ctx.io.env[GATEWAY_URL_ENV]);
    const token = ctx.io.env[TOKEN_ENV]?.trim() || undefined;
    const { probeGateway, redactorOf } = await import("@engram/gateway");
    const secret = redactorOf(token);
    const send = ctx.io.fetch;
    let result: Awaited<ReturnType<typeof Probe>>;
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
        `${this.name}: ${secret.text((e as Error).message)}`,
        "failure",
        `check that engram gateway runs at ${url} and, unless it runs under --insecure-loopback, that ${TOKEN_ENV} holds ${ctx.content.id}'s credential`,
      );
    }
    const n = result.released.length;
    return {
      ok: true,
      text: secret.text(
        `${this.name}: ${result.mode}, guard ${result.guard.state}, ${n} ${n === 1 ? "item" : "items"} released to the model, ${result.complete ? "a whole reply" : "a reply cut short"} in ${Math.round(result.timings.total_ms)} ms`,
      ),
      structured: secret.value({ verdict: "guarded", ...result }),
    };
  },
};

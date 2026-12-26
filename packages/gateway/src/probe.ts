// One question sent through a running gateway (card GV36), for the MCP tool
// engram_gateway_probe: how it went, never what the model said. It answers
// the mode, how the guard ended, the released items' ids and the times this
// caller saw; the reply is read to its end and dropped. The gateway says who
// it guarded as, and a probe that expected someone else answers nothing but
// that, so no one's released ids reach another actor through it.
import { GUARD_HEADERS, headerText, META_FORMAT, type Meta } from "./meta.ts";
import { redactorOf } from "./redact.ts";
import { HEADERS, type Mode } from "./route.ts";
import { sseEvents } from "./sse.ts";

export interface ProbeOptions {
  /** The gateway's URL, with or without `/v1`. */
  url: string;
  /** The bearer credential the probe asks with; none under --insecure-loopback. */
  token?: string | undefined;
  /** Who the gateway must have guarded the request as. */
  expect: string;
  model: string;
  question: string;
  audience?: readonly string[];
  mode?: Mode;
  timeout_ms?: number;
  fetch?: typeof fetch;
  /** Milliseconds on a monotonic clock. */
  timer?: () => number;
}

export interface ProbeResult {
  mode: Mode;
  asker: string;
  guard: Meta["guard"];
  released: string[];
  citations: Meta["citations"];
  withheld_sentences?: number;
  complete: boolean;
  label: string;
  /** As this caller saw them, in ms from the request: the headers, the first text, the end. */
  timings: { headers_ms: number; first_token_ms: number | null; total_ms: number };
}

/** The probe got no guarded reply; the message says why. */
export class ProbeFailed extends Error {}

export async function probeGateway(options: ProbeOptions): Promise<ProbeResult> {
  const timer = options.timer ?? (() => performance.now());
  const call = options.fetch ?? globalThis.fetch;
  const base = options.url.replace(/\/+$/, "").replace(/\/v1$/, "");
  const began = timer();
  const since = () => Math.round((timer() - began) * 1000) / 1000;
  let response: Response;
  try {
    response = await call(`${base}/v1/chat/completions`, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(options.timeout_ms ?? 120_000),
      headers: {
        "content-type": "application/json",
        ...(options.token === undefined ? {} : { authorization: `Bearer ${options.token}` }),
        ...(options.audience === undefined
          ? {}
          : { [HEADERS.audience]: options.audience.join(",") }),
        ...(options.mode === undefined ? {} : { [HEADERS.mode]: options.mode }),
      },
      body: JSON.stringify({
        model: options.model,
        stream: true,
        messages: [{ role: "user", content: options.question }],
      }),
    });
  } catch (e) {
    throw new ProbeFailed(
      (e as Error).name === "TimeoutError"
        ? "the gateway did not answer in time"
        : `no gateway answered at ${base}`,
    );
  }
  const headers_ms = since();
  if (response.status !== 200) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: unknown };
    } | null;
    const said = body?.error?.message;
    throw new ProbeFailed(
      `the gateway answered ${response.status}${typeof said === "string" ? `: ${redactorOf(options.token).text(said)}` : ""}`,
    );
  }
  const asker = response.headers.get(GUARD_HEADERS.asker);
  // Whatever answers may say back what it was sent, so nothing of it is shown with the credential in it.
  if (asker !== headerText(options.expect)) {
    await response.body?.cancel();
    throw new ProbeFailed(
      asker === null
        ? `what answered at ${base} is not an Engram gateway`
        : `the gateway guarded this request as someone other than ${options.expect}, so nothing it released is shown; give the gateway ${options.expect}'s own credential`,
    );
  }
  const { value } = redactorOf(options.token);
  let first: number | null = null;
  let meta: Meta | undefined;
  try {
    const body = response.body as ReadableStream<Uint8Array>;
    for await (const event of sseEvents(body.pipeThrough(new TextDecoderStream()))) {
      if (event.data === undefined || event.data === "[DONE]") continue;
      const chunk = JSON.parse(event.data) as {
        choices?: { delta?: { content?: unknown } }[];
        engram?: Meta;
      };
      if (chunk.engram?.format === META_FORMAT) meta = chunk.engram;
      const text = chunk.choices?.[0]?.delta?.content;
      if (first === null && typeof text === "string" && text !== "") first = since();
    }
  } catch {
    // A stream cut or malformed after its headers: judged by whether its metadata came.
  }
  if (meta === undefined) throw new ProbeFailed("the gateway's reply ended before its metadata");
  return value({
    mode: meta.mode,
    asker: options.expect,
    guard: meta.guard,
    released: meta.released.map((i) => i.item_id),
    citations: meta.citations,
    ...(meta.withheld_sentences === undefined
      ? {}
      : { withheld_sentences: meta.withheld_sentences }),
    complete: meta.complete,
    label: meta.label,
    timings: { headers_ms, first_token_ms: first, total_ms: since() },
  });
}

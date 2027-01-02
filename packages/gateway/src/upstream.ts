// The upstream (card GV36): the OpenAI-compatible server the guarded request
// goes to. One request is one call: no retry, since a second call would bill
// and answer twice, and no redirect followed, since the body holds released
// memory and goes only where the operator said. The key is the operator's
// (ENGRAM_GATEWAY_UPSTREAM_KEY); the caller's credential never leaves the
// gateway. The key is in no message this module makes, and an upstream's
// error text is passed on only with the key taken out of it, and not at all
// when the upstream refused the key itself, since a provider quotes part of it.
import { withoutEnd } from "@engram/core";
import { GatewayError } from "./errors.ts";
import { type Redactor, redactorOf } from "./redact.ts";

/** The variable holding the upstream's key; an environment variable, so no process list shows it. */
export const UPSTREAM_KEY_ENV = "ENGRAM_GATEWAY_UPSTREAM_KEY";
/** The variable naming the upstream when --upstream does not. */
export const UPSTREAM_ENV = "ENGRAM_GATEWAY_UPSTREAM";
/** The longest an upstream may stay silent, in ms: before its headers and between two pieces of a reply. */
export const UPSTREAM_TIMEOUT_MS = 300_000;
/** The longest a whole reply may take, in ms, however steadily it comes: half an hour. */
export const REPLY_LIMIT_MS = 30 * 60_000;
/** The largest reply read whole, and the largest single streamed event, in characters. */
export const MAX_REPLY_CHARS = 16 * 1024 * 1024;
/** The most characters one streamed reply may have, its events' own included. */
export const MAX_STREAM_CHARS = 8 * MAX_REPLY_CHARS;

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/**
 * The chat-completions URL of a base URL: `/v1/chat/completions` on one with
 * no path, else the path given with `/chat/completions` after it. Refused
 * with a message (thrown) when it is no http or https URL, carries a
 * credential, a query or a fragment, or is http beyond loopback, where the
 * released memory and the key would cross the network in the clear.
 */
export function upstreamUrl(spec: string): URL {
  let url: URL;
  try {
    url = new URL(spec);
  } catch {
    throw new Error("the upstream is not a URL such as http://127.0.0.1:8080/v1");
  }
  // Said without the URL: one refused here may hold a password.
  if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "")
    throw new Error(
      `the upstream URL carries a credential, a query or a fragment; give the base URL alone and the key in ${UPSTREAM_KEY_ENV}`,
    );
  if (url.protocol !== "https:" && !(url.protocol === "http:" && LOOPBACK.has(url.hostname)))
    throw new Error(
      `the upstream ${url.origin} must be https, or http on loopback: released memory is sent to it`,
    );
  const path = withoutEnd(url.pathname, "/");
  url.pathname = `${path === "" ? "/v1" : path}/chat/completions`;
  return url;
}

export const isLoopbackUrl = (url: URL) =>
  (url.protocol === "http:" || url.protocol === "https:") && LOOPBACK.has(url.hostname);

/** Why a key cannot be sent as a bearer credential, or undefined; it never repeats the key. */
export const keyRefusal = (key: string | undefined): string | undefined =>
  key === undefined || /^[\x21-\x7e]*$/.test(key)
    ? undefined
    : `${UPSTREAM_KEY_ENV} holds a space, a line break or a character no HTTP header carries`;

export interface UpstreamOptions {
  /** The base URL, checked by upstreamUrl. */
  url: string;
  /** Sent as the bearer credential; absent, none is sent. */
  key?: string | undefined;
  timeout_ms?: number;
  /** The longest a whole reply may take; REPLY_LIMIT_MS when absent. */
  reply_limit_ms?: number;
  fetch?: typeof fetch;
}

/** The upstream stopped before its reply ended; `code` says how. */
export class UpstreamCut extends Error {
  readonly code: "upstream_cut" | "upstream_timeout" | "upstream_too_large" | "upstream_malformed";
  constructor(code: UpstreamCut["code"], message: string) {
    super(message);
    this.code = code;
  }
}

/** A reply under way: its text piece by piece, each pulled when asked for. */
export interface UpstreamReply {
  contentType: string;
  text(): AsyncGenerator<string, void, undefined>;
  /** Ends the call without reading its reply. */
  cancel(): void;
}

export interface Upstream {
  url: URL;
  /**
   * Sends `body`; a GatewayError when no reply with status 200 came, quoting
   * the upstream's own error text only with `quote`. `signal` is the caller's.
   */
  send(
    body: string,
    options: { stream: boolean; quote: boolean; signal: AbortSignal },
  ): Promise<UpstreamReply>;
  /** Takes the key out of what the upstream says. */
  redactor: Redactor;
}

const MONTHS = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec";
const HTTP_DATE = new RegExp(
  `^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \\d{2} (?:${MONTHS}) \\d{4} \\d{2}:\\d{2}:\\d{2} GMT$`,
);
/**
 * An upstream's Retry-After as the caller is told it (RFC 9110, section
 * 10.2.3): whole seconds, at most a day, or a date written again from its
 * value; anything else is no Retry-After, whatever it says, and is not
 * passed on.
 */
export function retryAfter(value: string | null): string | undefined {
  if (value === null) return undefined;
  if (/^\d{1,5}$/.test(value)) return Number(value) <= 86_400 ? String(Number(value)) : undefined;
  if (!HTTP_DATE.test(value)) return undefined;
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : new Date(at).toUTCString();
}

export function createUpstream(options: UpstreamOptions): Upstream {
  const url = upstreamUrl(options.url);
  const refused = keyRefusal(options.key);
  if (refused !== undefined) throw new Error(refused);
  const timeout = options.timeout_ms ?? UPSTREAM_TIMEOUT_MS;
  const call = options.fetch ?? globalThis.fetch;
  const key = options.key === "" ? undefined : options.key;
  const redactor = redactorOf(key);
  const limit = options.reply_limit_ms ?? REPLY_LIMIT_MS;

  /** Runs `step`, aborting the call when it takes longer than the timeout. */
  async function timed<T>(step: Promise<T>, abort: AbortController): Promise<T> {
    const timer = setTimeout(() => abort.abort(SILENT), timeout);
    try {
      return await step;
    } finally {
      clearTimeout(timer);
    }
  }

  async function send(
    body: string,
    { stream, quote, signal }: { stream: boolean; quote: boolean; signal: AbortSignal },
  ): Promise<UpstreamReply> {
    const abort = new AbortController();
    const gone = () => abort.abort(signal.reason);
    if (signal.aborted) gone();
    signal.addEventListener("abort", gone, { once: true });
    // The whole reply's time, which a steady trickle of comments does not renew.
    const over = setTimeout(() => abort.abort(OVER), limit);
    over.unref?.();
    /** The call is done with, however it ended. */
    const done = () => {
      clearTimeout(over);
      signal.removeEventListener("abort", gone);
    };
    let response: Response;
    try {
      response = await timed(
        call(url, {
          method: "POST",
          redirect: "manual",
          signal: abort.signal,
          headers: {
            "content-type": "application/json",
            accept: stream ? "text/event-stream" : "application/json",
            "user-agent": "engram-gateway",
            ...(key === undefined ? {} : { authorization: `Bearer ${key}` }),
          },
          body,
        }),
        abort,
      );
    } catch {
      done();
      if (abort.signal.reason === SILENT || abort.signal.reason === OVER)
        throw new GatewayError(
          504,
          "upstream_timeout",
          `the upstream did not answer in ${Math.min(timeout, limit)} ms`,
        );
      throw new GatewayError(502, "upstream_unreachable", "the upstream could not be reached");
    }

    async function* text(): AsyncGenerator<string, void, undefined> {
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let ended = false;
      let length = 0;
      try {
        while (reader !== undefined) {
          let piece: Awaited<ReturnType<typeof reader.read>>;
          try {
            piece = await timed(reader.read(), abort);
          } catch {
            ended = true;
            if (abort.signal.reason === SILENT)
              throw new UpstreamCut(
                "upstream_timeout",
                `the upstream was silent for ${timeout} ms`,
              );
            if (abort.signal.reason === OVER)
              throw new UpstreamCut("upstream_timeout", `the reply took longer than ${limit} ms`);
            throw new UpstreamCut("upstream_cut", "the upstream's reply was cut off");
          }
          if (piece.done) break;
          const s = decoder.decode(piece.value, { stream: true });
          length += s.length;
          if (length > MAX_STREAM_CHARS)
            throw new UpstreamCut("upstream_too_large", "the upstream's reply is too large");
          if (s !== "") yield s;
        }
        ended = true;
        const rest = decoder.decode();
        if (rest !== "") yield rest;
      } finally {
        done();
        // Left early (the reader has what it needs, or the caller is gone): the call is ended.
        if (!ended) abort.abort();
      }
    }

    if (response.status !== 200)
      throw await refusal(response.status, response.headers, text(), quote);
    return {
      contentType: response.headers.get("content-type") ?? "",
      text,
      cancel: () => {
        done();
        abort.abort();
      },
    };
  }

  /** What the caller is told of an upstream's error status. */
  async function refusal(
    status: number,
    headers: Headers,
    text: AsyncGenerator<string>,
    quote: boolean,
  ): Promise<GatewayError> {
    let said = "";
    try {
      for await (const s of text) {
        said += s;
        if (said.length > 64 * 1024) break;
      }
    } catch {
      // A reply cut in its error text says nothing more.
    }
    if (status === 401 || status === 403)
      return new GatewayError(
        502,
        "upstream_refused_key",
        `the upstream refused this gateway's key (${status}); its operator sets ${UPSTREAM_KEY_ENV}`,
      );
    if (status < 400 || status >= 500)
      return new GatewayError(502, "upstream_error", `the upstream answered ${status}`);
    let message = "";
    try {
      const e = (JSON.parse(said) as { error?: { message?: unknown } | string }).error;
      const m = typeof e === "string" ? e : e?.message;
      if (quote && typeof m === "string") message = `: ${redactor.text(m).slice(0, 2000)}`;
    } catch {
      // Not JSON: the status alone is passed on.
    }
    const retry = retryAfter(headers.get("retry-after"));
    return new GatewayError(status, "upstream_error", `the upstream answered ${status}${message}`, {
      headers: retry === undefined ? {} : { "retry-after": retry },
    });
  }

  return { url, send, redactor };
}

const SILENT = Symbol("the upstream was silent past the timeout");
const OVER = Symbol("the whole reply took longer than its limit");

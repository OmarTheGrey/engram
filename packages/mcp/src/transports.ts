// The MCP server's two transports (card E8.4): stdio, which Claude Code and
// Codex launch as a child process, and streamable HTTP on a loopback port.
// The MCP specification asks a local streamable HTTP server to validate
// `Origin` and bind to localhost; it runs behind the HTTP API's own loopback
// guard (Host a loopback name with the port, a present Origin the server's
// own, bodies application/json; ADR 0027 decision 4). Card E8.12 (ADR
// 0042): it needs credentials or the waiver --insecure-loopback, as the API
// does, and refuses a bind the API would refuse, before binding.
//
// Card RV5: the HTTP transport keeps one server per MCP session (RV-SRF-6:
// a stateless transport built a server per request, so memory_simulate
// replayed an empty workload), and stdio answers the calls in flight when
// its input ends before it closes (RV-SRF-7: their replies were dropped,
// though their writes had committed). Review fix pass of PR #59 (RV5-5):
// HTTP sessions are capped, the least recently used evicted, idle ones
// expired at an injectable clock, and an ended session's next request is
// told why; stdio's drain timer is injectable. Card GV34: a session also ends
// when what its credential may read or act as changes in its file, and the
// client opens a new one, as after any 404; and a session that ends, for this
// or for the cap or idleness, takes no new request but answers the calls
// already running before its transport closes, within HTTP_DRAIN_MS.
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Readable, Writable } from "node:stream";
import type { Actor } from "@engram/core";
import {
  type AppAuth,
  type Attestation,
  appAuth,
  attested,
  baseUrl,
  bindRefusal,
  credentialGuard,
  isLoopbackAddress,
  isLoopbackHost,
  loopbackGuard,
  MAX_BODY_BYTES,
  notLoopbackBound,
  type Principal,
  type Principals,
  publicOriginOf,
  type ServeAuth,
  serveMetadata,
  UsageError,
} from "@engram/server";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { RunningCalls } from "./running-calls.ts";

/** The path the streamable HTTP endpoint answers on. */
export const MCP_PATH = "/mcp";

/** How long stdio waits, after its input ends, for the replies of calls in flight. */
export const STDIO_DRAIN_MS = 30_000;

/** The timer stdio's drain waits on; injected by tests (review fix pass of PR #59, RV5-5). */
export interface DrainTimers {
  setTimeout(fire: () => void, ms: number): unknown;
  clearTimeout(timer: unknown): void;
}

/**
 * Serves `server` over stdio until the client closes the stream or `stop` is
 * aborted. When the input ends, the calls already received are answered
 * first (up to STDIO_DRAIN_MS), so a client that writes its last request and
 * closes its end still gets the reply; `stop` closes at once.
 */
export async function serveStdio(
  server: Server,
  stdin: Readable,
  stdout: Writable,
  stop?: AbortSignal,
  timers: DrainTimers = { setTimeout, clearTimeout },
): Promise<void> {
  const transport = new StdioServerTransport(stdin, stdout);
  const closed = new Promise<"end" | "close">((done) => {
    transport.onclose = () => done("close");
    stdin.once("end", () => done("end"));
    stop?.addEventListener("abort", () => done("close"), { once: true });
  });
  // Requests received and not yet answered, counted at the transport. The
  // counters are in place before connect, which starts reading: input that
  // is already waiting is read at once.
  let inFlight = 0;
  let drained: (() => void) | undefined;
  let receive: StdioServerTransport["onmessage"];
  Object.defineProperty(transport, "onmessage", {
    configurable: true,
    get: (): StdioServerTransport["onmessage"] =>
      receive === undefined
        ? undefined
        : (message) => {
            if ("method" in message && "id" in message) inFlight++;
            receive?.(message);
          },
    set: (handler: StdioServerTransport["onmessage"]) => {
      receive = handler;
    },
  });
  const send = transport.send.bind(transport);
  transport.send = async (message) => {
    await send(message);
    if (!("method" in message) && "id" in message && --inFlight <= 0) drained?.();
  };
  await server.connect(transport);
  if ((await closed) === "end" && inFlight > 0 && !stop?.aborted) {
    let timer: unknown;
    await new Promise<void>((done) => {
      drained = done;
      timer = timers.setTimeout(done, STDIO_DRAIN_MS);
      stop?.addEventListener("abort", () => done(), { once: true });
    });
    timers.clearTimeout(timer);
  }
  await server.close();
}

/** How many MCP sessions the HTTP transport keeps; the least recently used is closed past it. */
export const MAX_HTTP_SESSIONS = 64;

/** How long an MCP session may go without a request before it is closed. */
export const MCP_IDLE_MS = 30 * 60_000;

/**
 * How long an ended session waits for the calls it was running (card GV34).
 * Longer than any tool is expected to take, since a call that is given up is
 * still running and may still store what it was asked to.
 */
export const HTTP_DRAIN_MS = 5 * 60_000;

/** How many ended session ids the transport remembers, to say why each ended. */
const ENDED_KEPT = 1024;

/** The HTTP transport's session limits (review fix pass of PR #59, RV5-5). */
export interface HttpSessionOptions {
  /** Sessions kept at once; the least recently used is evicted past it. Default MAX_HTTP_SESSIONS. */
  maxSessions?: number;
  /** A session with no request for this long is closed. Default MCP_IDLE_MS. */
  idleMs?: number;
  /** The idle clock, in milliseconds; the wall clock unless a test injects one. */
  now?: () => number;
  /** The timer an ended session's wait for its running calls is bounded by; a test injects one. */
  timers?: DrainTimers;
}

/** The real timer, which does not hold the process open. */
const REAL_TIMERS: DrainTimers = {
  setTimeout: (fire, ms) => setTimeout(fire, ms).unref(),
  clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
};

const sessionEnded = (message: string) =>
  Response.json({ jsonrpc: "2.0", error: { code: -32001, message }, id: null }, { status: 404 });

interface LiveSession {
  transport: WebStandardStreamableHTTPServerTransport;
  seen: number;
  /** Who started the session, on an authenticated server; every later request must be them. */
  principal: string | undefined;
  /** What its credential let it act as when it began (actorKey); a request whose credential says otherwise ends it. */
  actor: string | undefined;
  /** The calls it is answering: an ended session closes when it has none. */
  calls: RunningCalls;
}

/**
 * How the HTTP transport authenticates (card E8.12, ADR 0042): the served
 * app's auth, and under the waiver the launch actor's id, which its events
 * are attested as.
 */
export type McpHttpAuth = AppAuth & { asserted?: string };

/** One string per principal: a session is held by the credential that started it. */
const principalKey = (p: Principal) => `${p.method}\u0000${p.issuer ?? ""}\u0000${p.subject}`;

/**
 * What a credential lets its holder act as, as one string: the session's
 * tools are built once, for the actor its first request's credential named,
 * while the key file and the subjects file are reread (cards E8.12 and
 * GV32b), so a session is compared with its credential at every request.
 */
const actorKey = ({ actor }: Principal) =>
  JSON.stringify([actor.id, actor.level, [...actor.memberships].sort(), actor.source ?? null]);

/** Why a session whose credential changed is over; the client starts another, as after any ended session. */
const CREDENTIAL_CHANGED =
  "Session ended: what this credential may read or act as changed since the session began; start a new session";

/** The attestation of an MCP request's events (ADR 0042 decision 8). */
function mcpAttestation(auth: McpHttpAuth, principal: Principal | undefined): Attestation {
  return principal === undefined
    ? {
        surface: "mcp_http",
        method: "insecure_loopback",
        actor: auth.asserted ?? "unattributed",
        issuer: null,
        subject: null,
      }
    : {
        surface: "mcp_http",
        method: principal.method,
        actor: principal.actor.id,
        issuer: principal.issuer,
        subject: principal.subject,
        act: principal.act ?? null,
      };
}

/**
 * A Hono app with the streamable HTTP endpoint at MCP_PATH behind the
 * loopback guard. One server and transport per MCP session (the SDK's
 * stateful pattern): an initialize request with no `mcp-session-id` starts
 * one, later requests name it, and a DELETE ends it. A server holds its
 * session's own calls, so memory_simulate replays that session's workload
 * (card RV5, RV-SRF-6). Answers are JSON, not a stream. Session ids are
 * random UUIDs; they identify a session, they do not authenticate it
 * (loopback only, ADR 0027 decision 4).
 *
 * Bounds (review fix pass of PR #59, RV5-5): at most `maxSessions` are kept,
 * the least recently used evicted past it, and one idle for `idleMs` is
 * closed; a request naming an evicted or expired session is answered 404
 * with why, so a client knows to start a new one, where one the server never
 * held is "Session not found". Each session's own steps are bounded by its
 * server (createMcpServer's maxSteps). A session ended here answers the calls
 * it was already running, then closes (card GV34): they were dropped without
 * an answer, though a write among them had committed. The wait is bounded by
 * HTTP_DRAIN_MS, and at most `maxSessions` ended sessions wait; a call given
 * up is told its outcome is not known (running-calls.ts), as are those a
 * client's own DELETE leaves running, which closes the session at once.
 *
 * Authentication (card E8.12, ADR 0042): with credentials, every request to
 * MCP_PATH needs a bearer API key or token (the HTTP API's credentialGuard),
 * a new session's server is built for the credential's actor
 * (`makeServer(actor)`, which labels every call source `model`), and a
 * request naming a session started by another credential is refused (403):
 * a session id identifies a session, the credential authenticates it. The
 * protected-resource metadata (RFC 9728) is served at its well-known paths.
 * Under the waiver, or with no `auth` (tests of the session logic),
 * `makeServer()` builds the launch actor's server as before. Each request
 * runs in an attestation context (attest.ts), so the events its calls
 * append through an attesting log are recorded with who made them.
 */
export function mcpHttpApp(
  makeServer: (actor?: Actor) => Server,
  port: number,
  options: HttpSessionOptions & {
    auth?: McpHttpAuth;
    /** The clock credentials are judged at, ISO 8601 UTC; the wall clock unless injected. */
    clock?: () => string;
  } = {},
): Hono {
  const auth = options.auth;
  const principals: Principals = new WeakMap();
  const maxSessions = options.maxSessions ?? MAX_HTTP_SESSIONS;
  const idleMs = options.idleMs ?? MCP_IDLE_MS;
  const now = options.now ?? Date.now;
  const timers = options.timers ?? REAL_TIMERS;
  const app = new Hono();
  /** Live sessions, least recently used first (a Map keeps insertion order). */
  const sessions = new Map<string, LiveSession>();
  /** The ended sessions still answering calls, the longest waiting first: how each is given up. */
  const draining = new Set<() => void>();
  /** Why each recently ended session ended. */
  const ended = new Map<string, string>();
  const end = (sid: string, why: string) => {
    const live = sessions.get(sid);
    if (live === undefined) return;
    sessions.delete(sid);
    ended.set(sid, why);
    for (const old of [...ended.keys()]) {
      if (ended.size <= ENDED_KEPT) break;
      ended.delete(old);
    }
    // Out of the map, so nothing new reaches it; its running calls are answered first.
    if (live.calls.size === 0) {
      void live.transport.close();
      return;
    }
    const close = () => {
      timers.clearTimeout(timer);
      draining.delete(giveUp);
      live.calls.onDrained = undefined;
      void live.transport.close();
    };
    const giveUp = () => {
      live.calls.giveUp();
      close();
    };
    const timer = timers.setTimeout(giveUp, HTTP_DRAIN_MS);
    live.calls.onDrained = close;
    draining.add(giveUp);
    // As many may wait as may live: past that the one waiting longest is given up now.
    if (draining.size > maxSessions) [...draining][0]?.();
  };
  const expireIdle = () => {
    const t = now();
    for (const [sid, live] of [...sessions]) {
      if (t - live.seen > idleMs)
        end(
          sid,
          `Session expired: it had no request for more than ${idleMs} ms (idle) and was closed; start a new session`,
        );
    }
  };
  app.use("*", loopbackGuard(port, publicOriginOf(auth)));
  // The same cap as the HTTP API's (review finding R3-12).
  app.use(
    "*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: () =>
        Response.json(
          {
            error: {
              code: "payload_too_large",
              message: `request bodies are limited to ${MAX_BODY_BYTES} bytes`,
            },
          },
          { status: 413 },
        ),
    }),
  );
  if (auth?.mode === "credentials") {
    serveMetadata(app, auth.credentials, auth.resource);
    // Registered on MCP_PATH itself, so it runs for every request Hono routes
    // to the handler below, whatever its spelling: Hono matches on the
    // decoded path, and a check on the raw one let `/%6Dcp` through (review
    // finding E8.12-1).
    app.use(
      MCP_PATH,
      credentialGuard(
        auth.credentials,
        auth.resource,
        options.clock ?? (() => new Date().toISOString()),
        principals,
        () => true,
      ),
    );
  }
  app.all(MCP_PATH, async (c) => {
    expireIdle();
    const principal = principals.get(c.req.raw);
    // Fail closed: on a server with credentials, a request the guard did not
    // authenticate never reaches a session, whatever path brought it here.
    if (auth?.mode === "credentials" && principal === undefined)
      return Response.json(
        { error: { code: "unauthorized", message: "this server needs a bearer credential" } },
        { status: 401 },
      );
    const attesting = <T>(fn: () => Promise<T>): Promise<T> =>
      auth === undefined ? fn() : attested(mcpAttestation(auth, principal), fn);
    // Only a POST holds calls: a GET is a stream, a DELETE the session's own end.
    const handle = (live: LiveSession): Promise<Response> =>
      c.req.method !== "POST"
        ? attesting(() => live.transport.handleRequest(c.req.raw))
        : live.calls.answer(
            () => c.req.raw.json().catch(() => undefined),
            (message) =>
              attesting(() =>
                live.transport.handleRequest(
                  c.req.raw,
                  message === undefined ? undefined : { parsedBody: message },
                ),
              ),
          );
    const id = c.req.header("mcp-session-id");
    if (id !== undefined) {
      const known = sessions.get(id);
      if (known === undefined) return sessionEnded(ended.get(id) ?? "Session not found");
      if (principal !== undefined && known.principal !== principalKey(principal))
        return Response.json(
          {
            error: {
              code: "forbidden_actor",
              message: "this session was started by another credential",
            },
          },
          { status: 403 },
        );
      if (principal !== undefined && known.actor !== actorKey(principal)) {
        end(id, CREDENTIAL_CHANGED);
        return sessionEnded(CREDENTIAL_CHANGED);
      }
      // The most recently used goes last.
      sessions.delete(id);
      known.seen = now();
      sessions.set(id, known);
      return handle(known);
    }
    // No session named: the transport answers an initialize request with a
    // new session id and refuses anything else, and only an initialized
    // session is kept.
    const transport: WebStandardStreamableHTTPServerTransport =
      new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        enableJsonResponse: true,
        onsessioninitialized: (sid) => {
          live.seen = now();
          sessions.set(sid, live);
          for (const old of [...sessions.keys()]) {
            if (sessions.size <= maxSessions) break;
            end(
              old,
              `Session evicted: the server keeps at most ${maxSessions} sessions and closed this one, the least recently used; start a new session`,
            );
          }
        },
        onsessionclosed: (sid) => {
          sessions.delete(sid);
          // The client's own DELETE: the SDK closes the transport next, and drops what is pending.
          live.calls.giveUp();
        },
      });
    const live: LiveSession = {
      transport,
      seen: now(),
      principal: principal === undefined ? undefined : principalKey(principal),
      actor: principal === undefined ? undefined : actorKey(principal),
      calls: new RunningCalls(),
    };
    transport.onclose = () => {
      if (transport.sessionId !== undefined) sessions.delete(transport.sessionId);
    };
    // The credential's actor; the launch actor under the waiver.
    const server = makeServer(principal?.actor);
    await server.connect(transport);
    return handle(live);
  });
  return app;
}

export interface HttpListening {
  url: string;
  port: number;
  /** The resource URL of an authenticated server; undefined under the waiver. */
  resource: string | undefined;
  close(): Promise<void>;
}

/**
 * Serves streamable HTTP. `auth` is required (ADR 0042 decision 5):
 * credentials, or the waiver, which serves loopback only and attests events
 * as `asserted` (the launch actor's id). A bind bindRefusal refuses is a
 * UsageError before anything is bound.
 */
export function serveHttp(
  makeServer: (actor?: Actor) => Server,
  options: {
    host?: string;
    port: number;
    auth: ServeAuth;
    asserted?: string;
    /** The clock credentials are judged at, ISO 8601 UTC; the wall clock unless injected. */
    clock?: () => string;
  } & HttpSessionOptions,
): Promise<HttpListening> {
  const host = options.host ?? "127.0.0.1";
  const credentials = options.auth.insecureLoopback !== true;
  const refusal = bindRefusal({
    host,
    insecureLoopback: !credentials,
    credentials,
    resource: options.auth.insecureLoopback === true ? undefined : options.auth.resource,
  });
  if (refusal !== undefined) throw new UsageError(refusal);
  return import("@hono/node-server").then(
    ({ serve }) =>
      new Promise((resolveListening, reject) => {
        let app: Hono | undefined;
        const server = serve(
          {
            // The Node request rides along as env (card GV22: the client's
            // address, for the wrong-key limit per address).
            fetch: (request: Request, env: unknown) =>
              app ? app.fetch(request, env) : new Response("starting", { status: 503 }),
            hostname: host,
            port: options.port,
          },
          (info: AddressInfo) => {
            if (isLoopbackHost(host) && !isLoopbackAddress(info.address)) {
              server.close();
              reject(notLoopbackBound(info.address));
              return;
            }
            const { host: _host, port: _port, auth: serveAuth, asserted, ...limits } = options;
            const base = baseUrl(isLoopbackHost(host) ? host : "127.0.0.1", info.port);
            const auth: McpHttpAuth = {
              ...appAuth(serveAuth, `${base}${MCP_PATH}`, "mcp_http"),
              ...(asserted === undefined ? {} : { asserted }),
            };
            app = mcpHttpApp(makeServer, info.port, { ...limits, auth });
            resolveListening({
              url: `${base}${MCP_PATH}`,
              port: info.port,
              resource: auth.mode === "credentials" ? auth.resource : undefined,
              close: () =>
                new Promise((done, fail) => {
                  server.close((e) => (e ? fail(e) : done()));
                  (server as { closeAllConnections?: () => void }).closeAllConnections?.();
                }),
            });
          },
        );
        server.once("error", reject);
      }),
  );
}

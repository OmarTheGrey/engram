// The HTTP server (card E8.1, ADR 0027): a Hono app serving the route table
// over one workspace. The app is a fetch function (`app.fetch`), so the CLI
// and the MCP server call it in process through the generated client with no
// socket at all, and `engram serve` puts the same function on a loopback port
// (listen.ts).
//
// Authentication (card E8.12, ADR 0042): a served app (listen.ts) carries
// `auth`. With credentials, every API request but GET /health needs a
// bearer API key or token (auth.ts); the request's actor is bound to the
// credential's, its sent source ignored, and each event it appends is
// attested (attest.ts). Under `insecure-loopback` the body's actor is taken
// as given, as before, and its events are attested as waived. With no
// `auth` the app is the in-process client's (ADR 0027 decision 3): no
// credential, no attestation.
//
// Whatever the auth, a request is refused before any route runs when it
// breaks a rule of ADR 0027 decision 4, each with a test that fails without it:
//   - Host: a loopback name with the server's port (127.0.0.1, localhost,
//     [::1]), so a page whose DNS name was rebound to 127.0.0.1 is refused;
//   - Origin: when present, the server's own origin and nothing else (a
//     browser sends it on every cross-origin request and on same-origin POST);
//   - Content-Type: a request with a body must say application/json, which a
//     cross-site page cannot send without a preflight, and the preflight gets
//     no CORS headers, so it fails;
//   - no CORS header is ever sent;
//   - the body is capped (MAX_BODY_BYTES).
//
// Errors (ADR 0027 decision 6): a decision is 200 with its event; a request
// that fails its schema is 400, InvalidCallError 400, UnknownReadError 404
// (another actor's read too, ExplainDeniedError, so the two answer alike:
// card RD2), UnknownFindingError 404 (card E8.7), NotImplementedYet 501
// naming the card, NoStoreError 503, a log that cannot answer 503 (card GV21:
// log_unavailable when its database connection was lost, lease_lost when
// another server took its writer lease), UnverifiedActorError 403 (a replay
// from a self-asserted actor, card E9.6); anything else is 500 with no
// internals in the body, handed to `onError` (the server's own log, or the
// CLI's stderr in process).
import {
  clause,
  GUARD_RATE_ID,
  InvalidCallError,
  idProblem,
  inLanding,
  inReasonContext,
  type KeyLookup,
  LeaseLostError,
  logUnavailable,
  logUnavailableWords,
  NotImplementedYet,
  nestedDeeper,
  UnknownFindingError,
  UnknownReadError,
  UnreportedErasureError,
  withReasonTail,
} from "@engram/core";
import { type Context, Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { z } from "zod";
import { type Admission, clientOf, type Refusal, retryAfterSeconds } from "./admission.ts";
import { type Attestation, attested, DELEGATION_HEADER, type Surface } from "./attest.ts";
import {
  audienceDirectory,
  authenticate,
  bindActor,
  type Credentials,
  metadataPath,
  type Principal,
  protectedResourceMetadata,
  wwwAuthenticate,
} from "./auth.ts";
import type { ErrorResponse } from "./contract.ts";
import { noninterferenceRefusal, noninterferent } from "./disclosure.ts";
import type { DecisionExport } from "./export.ts";
import { GuardStats, StatsRefusedError } from "./guard-stats.ts";
import type { KeyStore } from "./keys.ts";
import {
  API_PREFIX,
  admissionAnswer,
  BrokenChainError,
  CHANGES_NOTHING,
  ROUTES,
  type Route,
  UnverifiedActorError,
} from "./routes.ts";
import { isApiPath, uiResponse } from "./static.ts";
import { LogEndedError, NoStoreError, type Workspace } from "./workspace.ts";

/** The largest request body accepted, in bytes. */
export const MAX_BODY_BYTES = 1024 * 1024;
/** The port `engram serve` listens on unless --port names another. */
export const DEFAULT_PORT = 7313;
/** The names a loopback Host header may carry. */
export const LOOPBACK_NAMES = ["127.0.0.1", "localhost", "[::1]"] as const;

/**
 * How a served app authenticates (ADR 0042 decision 5): credentials and the
 * server's resource URL (its audience unless the issuer setup names one, and
 * the subject of its protected-resource metadata), or the waiver.
 */
export type AppAuth =
  | { mode: "insecure-loopback"; surface?: Surface }
  | { mode: "credentials"; credentials: Credentials; resource: string; surface?: Surface };

/** The public origin a resource URL adds to the Host and Origin guards, if any (decision 7). */
export function publicOriginOf(auth: AppAuth | undefined): string | undefined {
  if (auth?.mode !== "credentials") return undefined;
  const url = new URL(auth.resource);
  const loopback = (LOOPBACK_NAMES as readonly string[]).includes(url.hostname.toLowerCase());
  return loopback ? undefined : url.origin;
}

export interface AppOptions {
  /** The port the server is reached on; the Host and Origin rules name it. */
  port: number;
  /** The time a call without `at` is made at (ISO 8601 UTC). */
  now: () => string;
  /** Where a 500's error goes; the response never carries it. */
  onError?: (error: unknown) => void;
  /**
   * The built inspector's directory (packages/ui/dist, card E8.5), served at
   * / beside the API; none when null or absent (static.ts).
   */
  ui?: string | null;
  /**
   * The decision export (card E8.13, ADR 0043): flushed after every API
   * call, so each event the call appended leaves as a span; none when absent,
   * the default. A failed flush goes to `onError` and never fails the call.
   */
  decisions?: DecisionExport;
  /** How a served app authenticates; absent for the in-process client (ADR 0027 decision 3). */
  auth?: AppAuth;
  /**
   * The surface an in-process app's guards are recorded under (card GV23):
   * `mcp_stdio` for the MCP server's own client over stdio, else in process.
   * A served app's surface is its auth's; an MCP session over HTTP is told
   * by its attestation.
   */
  surface?: "in_process" | "mcp_stdio";
  /**
   * The actors a server with credentials shows its guard statistics to
   * (`--stats-reader`, card GV23); none by default, so no credential reads
   * them until the operator names one.
   */
  statsReaders?: readonly string[];
  /** The guard statistics this app keeps; a new one, since now, unless a caller shares one. */
  guardStats?: GuardStats;
  /**
   * Card GV22: admission control of the guard route (admission.ts), on the
   * served path only: `engram serve` and `engram mcp --http` pass one with
   * their limits; the in-process client, the runner and every registered run
   * pass none, so their guards are never refused.
   */
  admission?: Admission;
}

type ErrorBody = z.infer<typeof ErrorResponse>;
type Code = ErrorBody["error"]["code"];

const failure = (
  status: number,
  code: Code,
  message: string,
  card?: string,
  recorded: readonly string[] = [],
) =>
  Response.json(
    {
      error: {
        code,
        message,
        ...(card === undefined ? {} : { card }),
        ...(recorded.length === 0 ? {} : { recorded }),
      },
    },
    { status },
  );

/** The Host values the app answers: each loopback name with its port. */
export function allowedHosts(port: number): string[] {
  return LOOPBACK_NAMES.map((name) => `${name}:${port}`);
}

/** The status and body an error thrown by a handler maps to. */
function mapError(
  e: unknown,
  onError: AppOptions["onError"],
  words: { ids?: boolean; changesNothing?: boolean } = {},
): Response {
  // Card GV24: before the error it extends.
  if (e instanceof BrokenChainError) return failure(400, "broken_chain", e.message);
  if (e instanceof InvalidCallError) return failure(400, "invalid_call", e.message);
  if (e instanceof UnknownReadError) return failure(404, "not_found", e.message);
  // Card E8.7: an id that names no open finding the actor may see, all alike.
  if (e instanceof UnknownFindingError) return failure(404, "not_found", e.message);
  if (e instanceof NotImplementedYet)
    return failure(501, "not_implemented", `not implemented yet (card ${e.card})`, e.card);
  if (e instanceof NoStoreError) return failure(503, "no_store", e.message);
  // Card GV21: what the health check says of a log this process serves no more.
  if (e instanceof LogEndedError) return failure(503, e.code, e.message);
  if (e instanceof UnverifiedActorError) return failure(403, "unverified_actor", e.message);
  // Card GV23: the guard statistics are the operator's; one refusal for anyone else.
  if (e instanceof StatsRefusedError) return failure(403, "forbidden_actor", e.message);
  onError?.(e);
  // Card GV21: the log cannot answer. The caller is told what it means for its
  // call, never the driver's own words (they name hosts), which go to onError.
  // A call of several steps commits each, and the error knows of the last
  // alone, so the words never say that nothing of the call was committed.
  // A lost lease has a code of its own: asked again, this server answers the
  // same, where a lost connection is made again by the next call.
  if (logUnavailable(e))
    return failure(
      503,
      e instanceof LeaseLostError ? "lease_lost" : "log_unavailable",
      logUnavailableWords(e, words),
      undefined,
      words.ids === false || words.changesNothing === true ? [] : e.recorded,
    );
  // Card GV69: an erasure that stands without its report. What is erased and
  // what to do is told in the plane's words, never what stopped it (onError).
  if (e instanceof UnreportedErasureError) return failure(500, "internal", e.account);
  return failure(500, "internal", "internal error");
}

/** The media type of a Content-Type header, lower case, without parameters. */
const mediaType = (header: string | undefined) => header?.split(";")[0]?.trim().toLowerCase() ?? "";

/** Hono's path syntax for an OpenAPI path: `{readId}` becomes `:readId`. */
export const honoPath = (path: string) => `${API_PREFIX}${path.replace(/\{(\w+)\}/g, ":$1")}`;

/** Methods whose body a browser could send cross-site without a preflight. */
const WITH_BODY = new Set(["POST", "PUT", "PATCH"]);

/**
 * The loopback rules of ADR 0027 decision 4 as one middleware: the Host is a
 * loopback name with `port`, a present Origin is the server's own, and a
 * request with a body says application/json. The MCP server's streamable
 * HTTP transport (packages/mcp) runs behind the same middleware.
 */
export function loopbackGuard(port: number, publicOrigin?: string): MiddlewareHandler {
  const hosts = new Set(allowedHosts(port));
  const origins = new Set([...hosts].map((h) => `http://${h}`));
  // An authenticated server behind a TLS proxy is also reached by its
  // resource URL's public name (ADR 0042 decision 7).
  if (publicOrigin !== undefined) {
    hosts.add(new URL(publicOrigin).host.toLowerCase());
    origins.add(publicOrigin.toLowerCase());
  }
  return async (c, next) => {
    // Under @hono/node-server the URL is built from the Host header; in
    // process it is the client's base URL. Either way both must be loopback.
    const header = c.req.header("host");
    const host = (header ?? new URL(c.req.url).host).toLowerCase();
    if (!hosts.has(host) || !hosts.has(new URL(c.req.url).host.toLowerCase()))
      return failure(403, "forbidden_host", "the Host header must name this loopback server");
    const origin = c.req.header("origin");
    if (origin !== undefined && !origins.has(origin.toLowerCase()))
      return failure(403, "forbidden_origin", "cross-origin requests are refused");
    if (
      WITH_BODY.has(c.req.method) &&
      mediaType(c.req.header("content-type")) !== "application/json"
    )
      return failure(415, "unsupported_media_type", "request bodies must be application/json");
    await next();
  };
}

/** The principal each authenticated request was bound to, by its Request. */
export type Principals = WeakMap<Request, Principal>;

/** The context variable holding when a request reached the app, on the workspace's timer (card GV23). */
const ARRIVED = "engramArrived" as never;

/**
 * The credential check of ADR 0042 decision 5 as one middleware: a path
 * `needsCredential` names needs a bearer credential the server accepts; a
 * 401 names the protected-resource metadata. The MCP server's HTTP
 * transport runs behind the same middleware.
 */
export function credentialGuard(
  credentials: Credentials,
  resource: string,
  now: () => string,
  principals: Principals,
  needsCredential: (pathname: string, method: string) => boolean,
): MiddlewareHandler {
  return async (c, next) => {
    const { pathname } = new URL(c.req.url);
    if (!needsCredential(pathname, c.req.method)) return next();
    const outcome = await authenticate(credentials, c.req.header("authorization"), {
      now: now(),
      audience: resource,
      from: clientOf(
        clientAddress(c.env),
        c.req.header("x-forwarded-for"),
        credentials.trustedProxy,
      ),
    });
    if (!outcome.ok) {
      const response = failure(
        outcome.status,
        outcome.status === 401
          ? "unauthorized"
          : outcome.status === 429
            ? "too_many_requests"
            : "forbidden_actor",
        outcome.message,
      );
      if (outcome.status === 401)
        response.headers.set("www-authenticate", wwwAuthenticate(resource, outcome.invalidToken));
      // Card GV22: a wrong-key limit says when to try again.
      if (outcome.status === 429)
        response.headers.set("retry-after", retryAfterSeconds(outcome.retry_after_ms));
      return response;
    }
    principals.set(c.req.raw, outcome.principal);
    await next();
  };
}

/**
 * The socket's peer as @hono/node-server hands it (env.incoming, the
 * Node request); undefined in process, where there is no socket.
 */
export function clientAddress(env: unknown): string | undefined {
  const a = (env as { incoming?: { socket?: { remoteAddress?: unknown } } } | undefined)?.incoming
    ?.socket?.remoteAddress;
  return typeof a === "string" && a !== "" ? a : undefined;
}

/** Serves the protected-resource metadata (RFC 9728) at its well-known paths. */
export function serveMetadata(app: Hono, credentials: Credentials, resource: string): void {
  const document = protectedResourceMetadata(resource, credentials);
  const paths = new Set([metadataPath(resource), "/.well-known/oauth-protected-resource"]);
  for (const path of paths) app.get(path, () => Response.json(document));
}

const HEALTH = `${API_PREFIX}/health`;
/** The guard route's path (card GV23: the only request whose arrival is timed). */
const GUARD_PATH = `${API_PREFIX}/guard`;

export function createApp(workspace: Workspace, options: AppOptions): Hono {
  const app = new Hono();
  const auth = options.auth;
  // Card GV23: a guard request's arrival on the workspace's timer, before any
  // loopback or credential check, so its served time includes them; no other
  // route reads the timer. Kept on the request's context: the body limit may
  // wrap the Request itself.
  const timer = workspace.deps.timer;
  if (timer !== undefined)
    app.use(GUARD_PATH, async (c, next) => {
      c.set(ARRIVED, timer());
      await next();
    });
  const stats = options.guardStats ?? new GuardStats(options.now());
  app.use("*", loopbackGuard(options.port, publicOriginOf(auth)));
  app.use(
    "*",
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: () =>
        failure(413, "payload_too_large", `request bodies are limited to ${MAX_BODY_BYTES} bytes`),
    }),
  );
  const principals: Principals = new WeakMap();
  if (auth?.mode === "credentials") {
    serveMetadata(app, auth.credentials, auth.resource);
    app.use(
      "*",
      credentialGuard(
        auth.credentials,
        auth.resource,
        options.now,
        principals,
        // Every API path but the health check; the inspector's files are public.
        (pathname, method) => isApiPath(pathname) && !(pathname === HEALTH && method === "GET"),
      ),
    );
  }

  for (const r of ROUTES) register(app, r, workspace, options, principals, stats);

  // The inspector's files, after the guards above and outside the API's
  // space: any path whose first segment is `api`, however spelled, gets the
  // API's JSON 404, never the page (isApiPath).
  const ui = options.ui ?? null;
  app.on(["GET", "HEAD"], "*", (c, next) => {
    const { pathname } = new URL(c.req.url);
    if (isApiPath(pathname)) return next();
    if (ui === null)
      return pathname === "/"
        ? failure(404, "not_found", "the inspector is not built; run make ui")
        : next();
    return uiResponse(ui, pathname, c.req.method === "HEAD") ?? next();
  });

  app.notFound(() => failure(404, "not_found", "no such route"));
  app.onError((e) => mapError(e, options.onError));
  return app;
}

/** The deepest a request's body is nested (card GV72): its check runs out of stack some way past it. */
export const BODY_NESTING_MAX = 1_000;

/**
 * Card GV72: the routes whose plane call decides itself whether it takes an
 * id only an older log holds (core's plane/named-in-log.ts). Every other
 * refuses an unsound actor here, the routes that never call the plane included.
 */
const NAMES_OLD_IDS: ReadonlySet<string> = new Set(["export", "exportSubject", "erase"]);

/** Why the actor a request claims to be is refused for its text, or null (core's idProblem). */
function unsoundActor(actor: Parameters<typeof bindActor>[1] | undefined): string | null {
  if (actor === undefined) return null;
  for (const [where, id] of [
    ["actor.id", actor.id],
    ...actor.memberships.map((m, i) => [`actor.memberships.${i}`, m] as const),
  ] as const) {
    const problem = idProblem(id);
    if (problem !== null) return `${where}: ${problem}`;
  }
  return null;
}

/** The actor a parsed body names, if it has one. */
const bodyActor = (body: unknown) =>
  (body as { actor?: Parameters<typeof bindActor>[1] } | undefined)?.actor;

function register(
  app: Hono,
  r: Route,
  workspace: Workspace,
  options: AppOptions,
  principals: Principals,
  stats: GuardStats,
): void {
  // Card GV23: the guard and the statistics routes alone get the statistics'
  // plumbing; every other route's handler is called without it.
  const timer = r.observed === "guard" ? workspace.deps.timer : undefined;
  const audience =
    options.auth?.mode === "credentials"
      ? audienceDirectory(options.auth.credentials)
      : workspace.audienceDirectory;
  app.on(r.method.toUpperCase(), honoPath(r.path), async (c) => {
    let body: unknown;
    if (r.request !== undefined) {
      let raw: unknown;
      try {
        raw = await c.req.json();
      } catch {
        return failure(400, "bad_request", "the body is not JSON");
      }
      // Card GV72: deeper than any schema's own walk of it goes; an item's
      // content between the gate's limit and this one is the plane's to refuse.
      if (nestedDeeper(raw, BODY_NESTING_MAX))
        return failure(
          400,
          "bad_request",
          `the body is nested more than ${BODY_NESTING_MAX} levels deep`,
        );
      const parsed = r.request.safeParse(raw);
      if (!parsed.success)
        return failure(
          400,
          "bad_request",
          parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "),
        );
      body = parsed.data;
    }
    // ADR 0042 decisions 3 and 4: an authenticated request acts as its
    // credential's actor, narrowed to the memberships it names; another id,
    // level or membership is refused before the Plane is called, and the
    // source it sent is replaced by the credential's (a delegate key's, on
    // any route but a governance one, by the model's: card TW38).
    const principal = principals.get(c.req.raw);
    // Fail closed (review finding E8.12-3): on a server with credentials a
    // route the guard did not authenticate never runs, however it was reached.
    if (options.auth?.mode === "credentials" && principal === undefined && r.id !== "health")
      return failure(401, "unauthorized", "this server needs a bearer credential (ADR 0042)");
    const claimed = bodyActor(body);
    const unsound = NAMES_OLD_IDS.has(r.id) ? null : unsoundActor(claimed);
    if (unsound !== null) return failure(400, "bad_request", unsound);
    if (principal !== undefined && claimed !== undefined) {
      const bound = bindActor(principal.actor, claimed, {
        delegate: principal.delegated === true,
        acts: r.acts,
      });
      if (!bound.ok) return failure(403, "forbidden_actor", bound.message);
      body = { ...(body as object), actor: bound.actor };
    }
    // Card GV31: under responses.noninterference a request naming a position
    // of the log is refused before the route runs (disclosure.ts).
    const noninterference = workspace.responses?.noninterference === true;
    const refused = noninterference ? noninterferenceRefusal(r.id, body) : undefined;
    if (refused !== undefined) return failure(400, "invalid_call", refused);
    const attestation = attestationOf(
      options.auth,
      principal,
      claimed?.id,
      c.req.header(DELEGATION_HEADER) === "mcp",
    );
    // Card GV23: a guard tells the statistics its stages, and the app its
    // served time once the answer is built; a guard that fails on the log
    // released nothing, which is counted, never held for a later append.
    // Whether a request may read the statistics is decided only when the
    // statistics route asks.
    const plumbing =
      r.observed === undefined
        ? undefined
        : stats.request({
            auth: options.auth,
            principal,
            readers: options.statsReaders ?? [],
            inProcess: options.surface,
            guard: r.observed === "guard",
          });
    let waitedMs: number | undefined;
    const call = () =>
      r.handler({
        ...(waitedMs === undefined ? {} : { waitedMs }),
        workspace,
        body,
        params: c.req.param() as Record<string, string>,
        now: options.now,
        ...(options.decisions === undefined
          ? {}
          : { annotate: options.decisions.annotate.bind(options.decisions) }),
        ...(plumbing === undefined
          ? {}
          : r.observed === "stats"
            ? { guardStats: stats, statsAllowed: plumbing.allowed }
            : { observeGuard: plumbing.observe }),
        selfAsserted: options.auth?.mode === "insecure-loopback",
        // Card TW62: what core is told agrees with what is attested. With a
        // credential its own mark decides (attestationOf), so a person's own
        // key sending the header acts as the person; without one (in
        // process, under the waiver) the header does.
        // A key an agent made for its person (card TW62's review, finding 1)
        // acts as a delegate's does: its person acts need their plans.
        delegated:
          principal !== undefined
            ? principal.delegated === true || principal.minted !== undefined
            : c.req.header(DELEGATION_HEADER) === "mcp",
        // Only the in-process MCP session's own record of the client's
        // answer is the person's acceptance (card TW62's review, finding 4).
        inProcess: options.auth === undefined,
        ...(principal?.minted === undefined ? {} : { viaKey: principal.minted }),
        ...(options.auth?.mode === "credentials" && options.auth.credentials.keys !== undefined
          ? { keyRecord: keyLookupOf(options.auth.credentials.keys, options.now) }
          : {}),
        // Card GV34: where an audience's ids resolve: the credentials a
        // server with them holds, else the workspace's --audience-keys.
        ...(audience === undefined ? {} : { audience }),
        ...(principal === undefined
          ? {}
          : {
              credentialActor: principal.actor,
              credentialDelegate: principal.delegated === true,
              credentialMinted: principal.minted !== undefined,
            }),
      });
    // Card TW62's review, finding 1: every allowed event a minted key's
    // request appends ends with the clause naming the plan the key was made on.
    // Every request runs in a reason context (card TW62's second review,
    // finding B), so a route that calls core outside the plane is covered too.
    const run =
      principal?.minted === undefined
        ? () => inReasonContext(call)
        : () =>
            withReasonTail(clause(personOf(principal.actor.id), principal.minted as string), call);
    // Card GV22: a guard whose request is read and whose actor is bound enters
    // the admission queue and waits for its turn; refused, the plane is never
    // called (admission.ts).
    const ticket =
      r.observed === "guard"
        ? options.admission?.enter(bodyActor(body)?.id ?? "unattributed")
        : undefined;
    if (ticket?.ok === false) return admissionRefusal(c, workspace, stats, ticket);
    try {
      if (ticket !== undefined) {
        const turn = await ticket.turn();
        if (!turn.ok) return admissionRefusal(c, workspace, stats, turn);
        waitedMs = turn.waited_ms;
      }
      // Card GV21: a route may read the log after its act's commit, or make
      // several; a loss then is told what the request had recorded (inLanding).
      const result = await inLanding(claimed?.id ?? principal?.actor.id, async () =>
        attestation === undefined ? run() : attested(attestation, run),
      );
      // Card GV31: the declared fields the option removes or redacts; without
      // it the answer is the route's, byte for byte.
      const response = c.json(
        (noninterference ? noninterferent(r.id, result) : result) as object,
        200,
      );
      if (plumbing !== undefined) {
        const arrived = c.get(ARRIVED) as number | undefined;
        // A timer that answers no number (NaN) gives no served time, never a
        // poisoned histogram (the collector also leaves any non-finite time out).
        const served = timer === undefined || arrived === undefined ? null : timer() - arrived;
        // Card GV32b (card GV23's finding): the first guard after an open that
        // recorded a policy change is kept apart, as after_policy_reload.
        if (r.id === "guard" && workspace.governance?.takePolicyChange() === true)
          stats.coldNext("after_policy_reload");
        plumbing.answered(served !== null && Number.isFinite(served) ? served : null);
        // Card GV7 counts here a deadline that left nothing; card GV22's
        // refusals were counted before the route ran (admissionRefusal).
      }
      return response;
    } catch (e) {
      // Under the option neither the ids nor the number of a call's events is told.
      const response = mapError(e, options.onError, {
        ids: !noninterference,
        changesNothing: CHANGES_NOTHING.has(r.id),
      });
      plumbing?.failed(response.status);
      return response;
    } finally {
      ticket?.release();
      // Card GV23's fix pass: the decision export is flushed after the
      // response, off its path, in one ordered task for every request answered
      // in the same turn (export.ts, later), never before the answer leaves.
      try {
        options.decisions?.later();
      } catch (e) {
        options.onError?.(e);
      }
    }
  });
}

/**
 * A guard refused by admission control (card GV22; plan rule 4): 200 with an
 * empty context and the refusal's rule, as any guard's answer (core's
 * refusedGuard, routes.ts admissionAnswer), the plane never called, nothing
 * appended; a Retry-After header says when to ask again. Under
 * responses.noninterference the declared fields are taken out as from any
 * guard's answer.
 */
function admissionRefusal(
  c: Context,
  workspace: Workspace,
  stats: GuardStats,
  refusal: Refusal,
): Response {
  stats.releasedNothing(refusal.rule === GUARD_RATE_ID ? "rate" : "overload");
  const answer = admissionAnswer(workspace, refusal.rule);
  const shown =
    workspace.responses?.noninterference === true ? noninterferent("guard", answer) : answer;
  const response = c.json(shown as object, 200);
  response.headers.set("retry-after", retryAfterSeconds(refusal.retry_after_ms));
  return response;
}

/** The person an actor id acts for: an import actor's importer, else itself. */
const personOf = (id: string) => (id.startsWith("import:") ? id.slice("import:".length) : id);

/** A served key store as the plane's key lookup (card TW62's review, finding 7). */
function keyLookupOf(store: KeyStore, now: () => string): KeyLookup {
  return (id) => {
    const k = store.record(id, now());
    return k === undefined
      ? undefined
      : {
          actor: k.actor.id,
          source: k.actor.source,
          expires: k.expires,
          ...(k.minted === undefined ? {} : { minted: k.minted }),
        };
  };
}

/**
 * What the side table records for a served request's events (ADR 0042
 * decision 8): the credential, or the waiver and the id the body asserted;
 * nothing in process. A delegated act is recorded under method `delegated`
 * (card E8.18): with credentials when its key is marked for delegation or
 * was made by an agent for its person (card TW62's review, finding 1), under
 * the waiver when the request carries DELEGATION_HEADER, which is as
 * self-asserted as everything else there.
 */
function attestationOf(
  auth: AppAuth | undefined,
  principal: Principal | undefined,
  claimedId: string | undefined,
  delegationHeader = false,
): Attestation | undefined {
  if (auth === undefined) return undefined;
  const surface = auth.surface ?? "http";
  if (principal !== undefined)
    return {
      surface,
      method:
        principal.delegated === true || principal.minted !== undefined
          ? "delegated"
          : principal.method,
      actor: principal.actor.id,
      issuer: principal.issuer,
      subject: principal.subject,
      act: principal.act ?? null,
    };
  if (auth.mode !== "insecure-loopback") return undefined;
  return {
    surface,
    method: delegationHeader ? "delegated" : "insecure_loopback",
    actor: claimedId ?? "unattributed",
    issuer: null,
    subject: null,
  };
}

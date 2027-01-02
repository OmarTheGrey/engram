// `engram serve` (card E8.2, ADR 0027): the HTTP server over the workspace
// its flags open, until the process is stopped (io.stop). Card E8.12 (ADR
// 0042): it accepts credentials, an API key file (--keys) or a token issuer
// (--issuer, --jwks, --subjects), or the waiver --insecure-loopback, under
// which actors are self-asserted as before; with neither it refuses to
// start. --as and --member name the viewer the inspector shows (plan
// decision 5). Card E8.13 (ADR 0043): --otlp or --export-jsonl exports the
// decisions its calls append, off unless named.
import { resolve } from "node:path";
import {
  type Admission,
  adoptionFailureReporter,
  adoptionRefusedReporter,
  bindRefusal,
  DEFAULT_PORT,
  type DecisionExport,
  exportConfig,
  exportsAnything,
  hasCredentialFlags,
  type KeyLimits,
  listen,
  openCredentials,
  openSinks,
  openWorkspace,
  type ServeAuth,
  startExport,
  unnamedProxyNotice,
  watchMemberships,
} from "@engram/server";
import {
  auditScopeOf,
  durabilityFlagOf,
  guardAdmissionOf,
  guardBatchOf,
  parse,
  retrievalOf,
} from "./commands.ts";
import { sayTextIndexBuilt } from "./connect.ts";
import { OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import { buildActor, checkTime, UsageError } from "./setup.ts";

export interface AuthFlags {
  "insecure-loopback"?: boolean | undefined;
  keys?: string | undefined;
  issuer?: string | undefined;
  jwks?: string | undefined;
  subjects?: string | undefined;
  audience?: string | undefined;
  resource?: string | undefined;
  "trusted-proxy"?: string | undefined;
}

/** The credential flags as the server reads them. */
export const credentialFlags = (values: AuthFlags) => ({
  ...(values.keys === undefined ? {} : { keys: values.keys }),
  ...(values.issuer === undefined ? {} : { issuer: values.issuer }),
  ...(values.jwks === undefined ? {} : { jwks: values.jwks }),
  ...(values.subjects === undefined ? {} : { subjects: values.subjects }),
  ...(values.audience === undefined ? {} : { audience: values.audience }),
  ...(values["trusted-proxy"] === undefined ? {} : { trustedProxy: values["trusted-proxy"] }),
});

/**
 * The ServeAuth the flags name, checked against the host first (bindRefusal),
 * then with its files opened, so a bad one is usage before anything binds.
 */
export function serveAuth(values: AuthFlags, host: string, io: Pick<Io, "cwd">): ServeAuth {
  const flags = credentialFlags(values);
  const refusal = bindRefusal({
    host,
    insecureLoopback: values["insecure-loopback"] === true,
    credentials: hasCredentialFlags(flags),
    resource: values.resource,
    trustedProxy: flags.trustedProxy,
    keys: flags.keys !== undefined,
  });
  if (refusal !== undefined) throw new UsageError(refusal);
  if (values["insecure-loopback"] === true) {
    if (values.resource !== undefined)
      throw new UsageError(
        "--resource names an authenticated server; --insecure-loopback has none",
      );
    return { insecureLoopback: true };
  }
  const credentials = openCredentials(flags, (p) => resolve(io.cwd, p));
  if (credentials === undefined) throw new UsageError("no credential flag given");
  return values.resource === undefined
    ? { credentials }
    : { credentials, resource: values.resource };
}

/** How often a server says how many guards and keys it refused, when the count moved. */
const REFUSALS_EVERY_MS = 60_000;

/**
 * Card GV22's review: says on stderr how many guards admission control and
 * how many keys the wrong-key limits refused since the start, when either
 * moved since it last said so. Nothing in the log or the decision export holds
 * a refusal, and a server under --noninterference answers no statistics, so
 * this is where its operator sees them. Counts only, never whose.
 */
export function refusalReport(
  label: string,
  err: (line: string) => void,
  admission: Admission | undefined,
  limits: KeyLimits | undefined,
): () => void {
  let last = "";
  return () => {
    const c = admission?.counts();
    const guards = c === undefined ? 0 : c.overloaded + c.rate;
    const keys = limits?.refused ?? 0;
    const said = [
      ...(guards === 0 || c === undefined
        ? []
        : [
            `${c.overloaded} ${c.overloaded === 1 ? "guard" : "guards"} as an overload, ${c.rate} past an actor's rate or share`,
          ]),
      ...(keys === 0 ? [] : [`${keys} API ${keys === 1 ? "key" : "keys"} past a wrong-key limit`]),
    ].join(", ");
    if (said === last) return;
    last = said;
    err(`${label}: refused since it started: ${said}\n`);
  };
}

/** Runs a refusal report every minute until the returned stop, which runs it once more. */
export function everyMinute(report: () => void): () => void {
  const timer = setInterval(report, REFUSALS_EVERY_MS);
  timer.unref();
  return () => {
    clearInterval(timer);
    report();
  };
}

/** Card GV22: the start line's words for the guard's admission control. */
export function admissionWords(admission: Admission | undefined): string {
  if (admission === undefined) return ", guard admission off";
  const { queue, share, rate, wait_ms } = admission.limits;
  return `, guard admission ${queue} held (${share} an actor)${rate === null ? "" : `, ${rate.per_second}/s per actor (burst ${rate.burst})`}${wait_ms === null ? "" : `, wait ${wait_ms} ms`}`;
}

export async function serveCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS.serve, false);
  let port = DEFAULT_PORT;
  if (values.port !== undefined) {
    port = Number(values.port);
    if (!/^\d+$/.test(values.port) || port > 65_535)
      throw new UsageError(`--port ${values.port} is not a port number`);
  }
  const auth = serveAuth(values, values.host ?? "127.0.0.1", io);
  if (values["stats-reader"] !== undefined && auth.insecureLoopback === true)
    throw new UsageError(
      "--stats-reader names who a server with credentials shows its guard statistics to; under --insecure-loopback every local caller reads them",
    );
  const viewer =
    values.as === undefined && values.member === undefined
      ? null
      : buildActor({ as: values.as, level: values.level, member: values.member }, values.owner);
  // Card GV32b: who is shown every recorded policy and membership change.
  const auditScope = auditScopeOf(values["audit-scope"], undefined);
  const exporting = exportConfig(values, io.env, io.cwd);
  // Cards GV5 and GV67: every guard on the plane's text index, unless the store is asked for.
  const retrieval = retrievalOf(values.retrieval, undefined);
  // Card GV6: the log's durability mode and the guards' batch, when asked.
  const durability = durabilityFlagOf(values.durability, undefined);
  const guardBatch = guardBatchOf(values["guard-batch"], undefined);
  // Card GV22: admission control of POST /guard, on with its defaults unless off.
  const admission = guardAdmissionOf(values["guard-admission"]);
  // Card GV34: a server with credentials resolves an audience from them; the
  // key file --audience-keys names serves only a server that holds none.
  const audienceKeys = values["audience-keys"];
  if (audienceKeys !== undefined && auth.insecureLoopback !== true)
    throw new UsageError(
      "--audience-keys names where an audience resolves on a server with no credentials (--insecure-loopback); a server with credentials resolves an audience from its --keys and --subjects",
    );
  const workspace = openWorkspace({
    store: values.store,
    root: values.root,
    owner: values.owner,
    importValidFrom: checkTime("--import-valid-from", values["import-valid-from"]),
    policy: values.policy,
    db: values.db,
    viewer,
    cwd: io.cwd,
    home: io.home,
    env: io.env,
    newId: io.newId,
    // Card GV1: the store's memories adopted in the background, so POST /guard runs no adoption.
    adoption: {
      now: io.now,
      // Each failed pass printed, counted and, with the export on, a span (finding 7).
      onRefused: adoptionRefusedReporter({ label: "engram serve", err: io.err }),
      onError: adoptionFailureReporter({
        label: "engram serve",
        err: io.err,
        now: io.now,
        decisions: () => decisions,
        store: () => workspace.store,
        failures: () => workspace.adoption?.stats().failures ?? 0,
      }),
    },
    // Card GV31: the answers without the declared fields the option removes.
    ...(values.noninterference === true ? { responses: { noninterference: true } } : {}),
    ...(retrieval === undefined ? {} : { retrieval }),
    ...(durability === undefined ? {} : { durability }),
    ...(guardBatch === undefined ? {} : { guardBatch }),
    // Card GV32b: the open records a policy change, named for --as (else the
    // process principal); every event names the policy's sha256.
    governance: {
      actor: () => viewer?.id,
      now: () => io.now(),
      ...(auditScope === undefined ? {} : { auditScope }),
    },
    ...(audienceKeys === undefined ? {} : { audienceKeys }),
    // Card GV21: one writer per served log, its lease taken at open below.
    lease: {
      holder: `engram serve pid ${process.pid}`,
      at: io.now,
      onLost: (words) => io.err(`engram serve: ${words}\n`),
    },
  });
  // Card GV32b: the memberships the credential files configure, recorded.
  const watch =
    auth.insecureLoopback === true
      ? undefined
      : watchMemberships(workspace, auth.credentials, {
          now: () => io.now(),
          onError: (e) =>
            io.err(
              `engram serve: a membership reread failed: ${e instanceof Error ? e.message : String(e)}\n`,
            ),
        });
  let decisions: DecisionExport | undefined;
  const failed = (e: unknown) =>
    io.err(`engram serve: decision export failed: ${e instanceof Error ? e.message : String(e)}\n`);
  /**
   * Ends the export while the log is still open (card GV49): the background
   * adoption's last pass first, then every event since the last flush sent
   * (an adoption pass after the last request asks for no flush of its own),
   * then the sinks stopped. Runs on a clean stop and when anything after the
   * export started throws (a port already in use), so no sink is left open.
   */
  const endExport = async () => {
    const ending = decisions;
    decisions = undefined;
    if (ending === undefined) return;
    await workspace.adoption?.stop();
    try {
      ending.flush();
    } catch (e) {
      failed(e);
    }
    await ending.close();
  };
  try {
    workspace.open();
    sayTextIndexBuilt("engram serve", io, workspace);
    // Card GV32b: what the open recorded of the policy, and the first reread.
    const changed = workspace.governance?.policy()?.event;
    if (changed !== null && changed !== undefined)
      io.out(
        `engram serve: recorded a policy change at seq ${changed.seq} (engram policy history)\n`,
      );
    const first = await watch?.start();
    if (first !== undefined && first !== null && first.events.length > 0)
      io.out(
        `engram serve: recorded ${first.events.length} membership change${first.events.length === 1 ? "" : "s"} (engram policy history)\n`,
      );
    // The decision export (card E8.13, ADR 0043): off unless --otlp or --export-jsonl names a sink.
    decisions = exportsAnything(exporting)
      ? startExport(workspace.deps.db, openSinks(exporting, failed), failed)
      : undefined;
    const server = await listen(workspace, {
      ...(decisions ? { decisions } : {}),
      host: values.host,
      port,
      now: io.now,
      auth,
      // Card GV23: the actors shown the guard statistics on a server with credentials.
      ...(values["stats-reader"] === undefined ? {} : { statsReaders: values["stats-reader"] }),
      ...(admission === undefined ? {} : { admission }),
      onError: (e) =>
        io.err(`engram serve: internal error: ${e instanceof Error ? e.message : String(e)}\n`),
    });
    const store = workspace.store
      ? `store ${workspace.store.name} at ${workspace.store.root}`
      : "no store";
    const access =
      server.resource === undefined
        ? "insecure loopback: actors are self-asserted"
        : `authenticated, resource ${server.resource}`;
    io.out(
      `engram serve: listening on ${server.url} (log ${workspace.target.label}, ${workspace.policyLabel}, ${store}, viewer ${viewer?.id ?? "none"}, ${access}${values.noninterference === true ? ", noninterference: the declared fields removed (engram doctor --disclosure)" : ""}${retrieval === "store" ? ", guards by the store's own search" : ", guards on the text index"}${guardBatch === undefined ? "" : ", guards batched on a read snapshot"}${admissionWords(admission)}${durability === "normal" ? ", durability normal: a commit survives an application crash, not a power loss" : ""})\n`,
    );
    // Card GV21: the lease this server writes the log under.
    const lease = workspace.writerLease();
    if (lease !== undefined)
      io.out(
        `engram serve: holds the log's writer lease, epoch ${lease.epoch}; a second server on this log is refused until this one stops\n`,
      );
    if (decisions)
      io.out(
        `engram serve: exporting decisions to ${decisions.sinks.map((s) => s.label).join(", ")}\n`,
      );
    const limits = auth.insecureLoopback === true ? undefined : auth.credentials.limits;
    const stopReport = everyMinute(refusalReport("engram serve", io.err, admission, limits));
    const notice = unnamedProxyNotice({
      host: values.host ?? "127.0.0.1",
      keys: values.keys !== undefined,
      resource: values.resource,
      trustedProxy: values["trusted-proxy"],
    });
    if (notice !== undefined) io.err(`engram serve: ${notice}\n`);
    await new Promise<void>((done) => {
      if (io.stop === undefined) return;
      if (io.stop.aborted) done();
      else io.stop.addEventListener("abort", () => done(), { once: true });
    });
    await server.close();
    stopReport();
    await watch?.stop();
    // A background adoption pass still running ends before the log closes.
    await workspace.adoption?.stop();
    await endExport();
    io.out("engram serve: stopped\n");
    return 0;
  } finally {
    await watch?.stop();
    try {
      await endExport();
    } finally {
      workspace.close();
    }
  }
}

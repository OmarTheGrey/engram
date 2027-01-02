// `engram gateway` (card GV36, ADR 0074): the OpenAI-shaped endpoint of
// packages/gateway over the workspace its flags open, until the process is
// stopped. The flags are engram serve's for the workspace and the
// credentials; what is its own is the upstream, the mode, and the guard's
// deadline and cap. The upstream's key is read from the environment only, so
// no process list and no saved command shows it, and it is printed nowhere.
import { GUARD_DEADLINE_MAX_MS, GUARD_K_MAX } from "@engram/core";
import {
  DEADLINE_MS,
  GATEWAY_PORT,
  gatewayRefusal,
  isLoopbackUrl,
  listenGateway,
  MODES,
  type Mode,
  UPSTREAM_ENV,
  UPSTREAM_KEY_ENV,
  UPSTREAM_TIMEOUT_MS,
  upstreamUrl,
} from "@engram/gateway";
import {
  adoptionFailureReporter,
  adoptionRefusedReporter,
  type DecisionExport,
  exportConfig,
  exportsAnything,
  openSinks,
  openWorkspace,
  startExport,
  unnamedProxyNotice,
  watchMemberships,
} from "@engram/server";
import { durabilityFlagOf, guardAdmissionOf, parse } from "./commands.ts";
import { sayTextIndexBuilt } from "./connect.ts";
import type { CheckResult } from "./doctor.ts";
import { OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import { admissionWords, everyMinute, refusalReport, serveAuth } from "./serve.ts";
import { buildActor, checkTime, UsageError } from "./setup.ts";

/** A whole number flag within its bounds, or undefined when not given. */
function whole(flag: string, value: string | undefined, min: number, max: number) {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!/^\d+$/.test(value) || n < min || n > max)
    throw new UsageError(`${flag} ${value} is not a whole number from ${min} to ${max}`);
  return n;
}

/** The upstream --upstream names, else ENGRAM_GATEWAY_UPSTREAM; an empty variable names none. */
const upstreamOf = (flag: string | undefined, env: Io["env"]) =>
  flag ?? (env[UPSTREAM_ENV] || undefined);

export async function gatewayCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS.gateway, false);
  const url = upstreamOf(values.upstream, io.env);
  if (url === undefined)
    throw new UsageError(
      `name the upstream: --upstream <url> or ${UPSTREAM_ENV}, the base URL of an OpenAI-compatible server such as http://127.0.0.1:8080/v1`,
    );
  const mode = values.mode ?? "annotate";
  if (!(MODES as readonly string[]).includes(mode))
    throw new UsageError(`--mode ${mode} is not one of ${MODES.join(", ")}`);
  const port = whole("--port", values.port, 0, 65_535) ?? GATEWAY_PORT;
  const deadline_ms =
    whole("--deadline-ms", values["deadline-ms"], 0, GUARD_DEADLINE_MAX_MS) ?? DEADLINE_MS;
  const k = whole("--k", values.k, 1, GUARD_K_MAX);
  const timeout_ms = whole(
    "--upstream-timeout-ms",
    values["upstream-timeout-ms"],
    1,
    UPSTREAM_TIMEOUT_MS,
  );
  const key = io.env[UPSTREAM_KEY_ENV]?.trim() || undefined;
  const auth = serveAuth(values, values.host ?? "127.0.0.1", io);
  const named =
    values.as !== undefined || values.member !== undefined || values.level !== undefined;
  const waived = auth.insecureLoopback === true;
  // The asker under the waiver: a request to it carries no actor, so the operator names the one.
  const asker =
    named || (waived && values.owner !== undefined) ? buildActor(values, values.owner) : undefined;
  const options = {
    auth,
    mode: mode as Mode,
    upstream: { url, key, ...(timeout_ms === undefined ? {} : { timeout_ms }) },
    ...(asker === undefined ? {} : { asker }),
    ...(values.host === undefined ? {} : { host: values.host }),
    port,
    deadline_ms,
    ...(k === undefined ? {} : { k }),
    offline: io.env.ENGRAM_OFFLINE === "1",
  };
  const refusal = gatewayRefusal(options);
  if (refusal !== undefined) throw new UsageError(refusal);
  const audienceKeys = values["audience-keys"];
  if (audienceKeys !== undefined && !waived)
    throw new UsageError(
      "--audience-keys names where an audience resolves with no credentials (--insecure-loopback); with them it resolves from --keys and --subjects",
    );
  const exporting = exportConfig(values, io.env, io.cwd);
  const durability = durabilityFlagOf(values.durability, undefined);
  // Card GV22: admission control of the guards, on with its defaults unless off.
  const admission = guardAdmissionOf(values["guard-admission"]);
  const workspace = openWorkspace({
    store: values.store,
    root: values.root,
    owner: values.owner,
    importValidFrom: checkTime("--import-valid-from", values["import-valid-from"]),
    policy: values.policy,
    db: values.db,
    cwd: io.cwd,
    home: io.home,
    env: io.env,
    newId: io.newId,
    // The guard runs no adoption (card GV1), so a store's memories are adopted behind it.
    adoption: {
      now: io.now,
      onRefused: adoptionRefusedReporter({ label: "engram gateway", err: io.err }),
      onError: adoptionFailureReporter({
        label: "engram gateway",
        err: io.err,
        now: io.now,
        decisions: () => decisions,
        store: () => workspace.store,
        failures: () => workspace.adoption?.stats().failures ?? 0,
      }),
    },
    // A question put to a model is a sentence: it finds memory by its words
    // (card GV5), and only that fetch is one the deadline bounds (card GV7).
    retrieval: "index",
    // Card GV32b: the open records a policy change, and every guard's event names the policy's sha256.
    governance: { actor: () => asker?.id, now: () => io.now() },
    ...(values.noninterference === true ? { responses: { noninterference: true } } : {}),
    ...(durability === undefined ? {} : { durability }),
    ...(audienceKeys === undefined ? {} : { audienceKeys }),
    // Card GV21: one writer per served log, its lease taken at open below, as engram serve takes it.
    lease: {
      holder: `engram gateway pid ${process.pid}`,
      at: io.now,
      onLost: (words) => io.err(`engram gateway: ${words}\n`),
    },
  });
  // Card GV32b: the memberships the credential files configure, recorded, as engram serve records them.
  const watch =
    auth.insecureLoopback === true
      ? undefined
      : watchMemberships(workspace, auth.credentials, {
          now: () => io.now(),
          onError: (e) =>
            io.err(
              `engram gateway: a membership reread failed: ${e instanceof Error ? e.message : String(e)}\n`,
            ),
        });
  let decisions: DecisionExport | undefined;
  const failed = (e: unknown) =>
    io.err(
      `engram gateway: decision export failed: ${e instanceof Error ? e.message : String(e)}\n`,
    );
  /** Ends the export while the log is open: the last adoption pass, what it appended, then the sinks. */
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
    sayTextIndexBuilt("engram gateway", io, workspace);
    decisions = exportsAnything(exporting)
      ? startExport(workspace.deps.db, openSinks(exporting, failed), failed)
      : undefined;
    const changed = workspace.governance?.policy()?.event;
    if (changed !== null && changed !== undefined)
      io.out(
        `engram gateway: recorded a policy change at seq ${changed.seq} (engram policy history)\n`,
      );
    const members = (await watch?.start())?.events.length ?? 0;
    if (members > 0)
      io.out(
        `engram gateway: recorded ${members} membership ${members === 1 ? "change" : "changes"} (engram policy history)\n`,
      );
    const gateway = await listenGateway(workspace, {
      ...options,
      now: io.now,
      ...(decisions === undefined ? {} : { decisions }),
      admission: admission ?? false,
      onError: (e) =>
        io.err(`engram gateway: internal error: ${e instanceof Error ? e.message : String(e)}\n`),
    });
    const store = workspace.store
      ? `store ${workspace.store.name} at ${workspace.store.root}`
      : "no store";
    io.out(
      `engram gateway: listening on ${gateway.url} in ${mode} mode; an OpenAI client's base URL is ${gateway.url}/v1 (upstream ${gateway.upstream}, ${key === undefined ? "no key" : `its key from ${UPSTREAM_KEY_ENV}`}; log ${workspace.target.label}, ${workspace.policyLabel}, ${store}; guards within ${deadline_ms} ms${admissionWords(admission)}; ${asker === undefined ? `authenticated, resource ${gateway.resource}` : `insecure loopback: every request asks as ${asker.id}`})\n`,
    );
    const lease = workspace.writerLease();
    if (lease !== undefined)
      io.out(
        `engram gateway: holds the log's writer lease, epoch ${lease.epoch}; a second server on this log is refused until this one stops\n`,
      );
    if (decisions)
      io.out(
        `engram gateway: exporting decisions to ${decisions.sinks.map((s) => s.label).join(", ")}\n`,
      );
    // Card GV22: a refusal is in no log, so it is counted here, as engram serve counts it.
    const limits = auth.insecureLoopback === true ? undefined : auth.credentials.limits;
    const stopReport = everyMinute(refusalReport("engram gateway", io.err, admission, limits));
    const notice = unnamedProxyNotice({
      host: values.host ?? "127.0.0.1",
      keys: values.keys !== undefined,
      resource: values.resource,
      trustedProxy: values["trusted-proxy"],
    });
    if (notice !== undefined) io.err(`engram gateway: ${notice}\n`);
    await new Promise<void>((done) => {
      if (io.stop === undefined) return;
      if (io.stop.aborted) done();
      else io.stop.addEventListener("abort", () => done(), { once: true });
    });
    await gateway.close();
    stopReport();
    await watch?.stop();
    await workspace.adoption?.stop();
    await endExport();
    io.out("engram gateway: stopped\n");
    return 0;
  } finally {
    try {
      await watch?.stop();
      await endExport();
    } finally {
      workspace.close();
    }
  }
}

/** How long doctor waits for the upstream to answer. */
const REACH_MS = 5_000;

/**
 * Doctor's check of the upstream a gateway would call (card GV36): whether
 * anything answers at its URL. It asks with no key, no body and no memory, so
 * it can tell a server is there, not that it takes the key or has a model.
 */
export async function checkGateway(
  flag: string | undefined,
  io: Pick<Io, "env" | "fetch">,
): Promise<CheckResult> {
  const spec = upstreamOf(flag, io.env);
  if (spec === undefined) return ["skip", `no upstream given (--upstream or ${UPSTREAM_ENV})`];
  let url: URL;
  try {
    url = upstreamUrl(spec);
  } catch (e) {
    return ["fail", (e as Error).message];
  }
  const key = `${UPSTREAM_KEY_ENV} ${io.env[UPSTREAM_KEY_ENV]?.trim() ? "set" : "not set"}`;
  if (io.env.ENGRAM_OFFLINE === "1" && !isLoopbackUrl(url))
    return ["skip", `${url.href} is beyond loopback, and ENGRAM_OFFLINE=1; ${key}`];
  const call = io.fetch ?? ((request: Request) => globalThis.fetch(request));
  try {
    const r = await call(
      new Request(url, { redirect: "manual", signal: AbortSignal.timeout(REACH_MS) }),
    );
    await r.body?.cancel();
    return ["ok", `${url.href} answers (${r.status} to a request with no key or body); ${key}`];
  } catch {
    return ["warn", `nothing answers at ${url.href}; ${key}`];
  }
}

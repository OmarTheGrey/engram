// `engram mcp` (card E8.4, plan decision 6): the MCP server for Claude Code
// and Codex, over stdio (the default: the harness launches it) or streamable
// HTTP on a loopback port (--http). Its identity is fixed here, at launch:
// --as and --member name the one actor every tool call is made as, with
// source `model`; the model cannot choose another. Each tool call is one
// client call, in process over the workspace the flags open or to the server
// --server names. Nothing but the MCP protocol is written to stdout.
//
// Card E8.12 (ADR 0042): over --http the server needs credentials (--keys,
// or --issuer with --jwks and --subjects), and then each session is the
// actor its credential names, so --as, --member and --level are refused; or
// the waiver --insecure-loopback, under which the launch actor is used as
// before. stdio keeps --as and takes no credential flag.
//
// Card E8.18 (ADR 0060): --tools agent (the default) lists every operation of
// the HTTP API as a tool, the agent profile; --tools c7 lists condition C7's
// four. Under the agent profile, --authority delegated (the default) makes
// each governance act as the launch principal with source user, while
// content is still written with source model; --authority model keeps one
// model-sourced actor, so the plane denies what it reserves to a person.
// Over --server with credentials, the authority actor is the user-sourced
// credential ENGRAM_AUTHORITY_TOKEN names (checked like ENGRAM_TOKEN, and for
// the same actor); over --http with credentials, governance stays model
// (backlog row "Delegated authority over the MCP's HTTP transport").
//
// Card E8.8: --review lists the approval tools. Over --server (or
// ENGRAM_SERVER_URL) the MCP server starts only when the credential it sends
// is model-sourced (modelSourced, review finding E8.8-3 and its follow-up), so
// every call keeps source model over HTTP too, and an agent's approval is the
// plane's deny there as in process.
import type { Actor } from "@engram/core";
import { type Authority, createMcpServer, serveHttp, serveStdio, toolsetsOf } from "@engram/mcp";
import { createEngramClient, type EngramClient } from "@engram/sdk";
import {
  adoptionFailureReporter,
  adoptionRefusedReporter,
  audienceDirectory,
  type LocalWorkspace,
  type MembershipWatch,
  unnamedProxyNotice,
  watchMemberships,
} from "@engram/server";
import {
  audienceKeysOf,
  auditScopeOf,
  durabilityFlagOf,
  guardAdmissionOf,
  guardBatchOf,
  parse,
  retrievalOf,
} from "./commands.ts";
import { connect, serverOf, withToken } from "./connect.ts";
import { mcpExtraTools } from "./mcp-tools.ts";
import { AUTH_OPTIONS, OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import { admissionWords, everyMinute, refusalReport, serveAuth } from "./serve.ts";
import { buildActor, checkTime, UsageError } from "./setup.ts";

const MODEL_KEY =
  "create a model-sourced key with engram key create --keys <file> --as <principal> --source model --expires <iso>, give it to engram serve's key file, and set ENGRAM_TOKEN to it";

/**
 * Over --server, the credential the MCP server will send must be
 * model-sourced (card E8.8, the orchestrator's decision on finding
 * 2026-12-01-e8-8-finding-mcp-source-over-server): a server with credentials
 * stamps every call with its credential's source (ADR 0042), so a person's
 * user key would turn the agent's writes into user content and its approvals
 * into a reviewer's. GET /viewer names the credential's actor; anything but
 * source model is refused before a tool is served. A server under the
 * waiver (`credential` false) believes the sent source, which is model. It
 * fails closed (verification N1): an answer without `credential` is a server
 * from before this check, refused. And the credential's actor must be the
 * launch actor, when there is one (N2), or every call would be refused.
 */
async function modelSourced(
  client: EngramClient,
  server: string,
  launch: Actor | undefined,
): Promise<boolean> {
  const { data, response } = await client.GET("/api/v1/viewer");
  if (response.status === 401)
    throw new UsageError(
      `the server at ${server} needs a credential and ENGRAM_TOKEN gives none it accepts; every MCP call must be made with source model, so ${MODEL_KEY}`,
    );
  if (data === undefined)
    throw new Error(`the server at ${server} answered ${response.status} to GET /api/v1/viewer`);
  // The generated client does not validate answers: only an explicit false is the waiver.
  const credential = (data as { credential?: unknown }).credential;
  if (credential === false) return false;
  if (credential !== true)
    throw new UsageError(
      `the server at ${server} predates the check that every MCP call is made with source model (its GET /api/v1/viewer does not say whether it answers for a credential, card E8.8); upgrade it before engram mcp --server uses it`,
    );
  const source = data.viewer?.source ?? "none";
  if (source !== "model")
    throw new UsageError(
      `ENGRAM_TOKEN is a credential of source ${source}, and the server at ${server} stamps every call with it (ADR 0042), so the agent would act as ${data.viewer?.id ?? "its actor"} with source ${source}; every MCP call must be made with source model: ${MODEL_KEY}`,
    );
  const held = data.viewer?.id;
  if (launch !== undefined && held !== launch.id)
    throw new UsageError(
      `ENGRAM_TOKEN is a credential of ${held ?? "no actor"}, but engram mcp would act as ${launch.id}; the server refuses every call made as another actor than its credential's (ADR 0042), so give --as ${held ?? "<its actor>"} or a model-sourced key of ${launch.id}`,
    );
  return true;
}

/** The variable holding the authority actor's user-sourced credential over --server (card E8.18). */
export const AUTHORITY_TOKEN_ENV = "ENGRAM_AUTHORITY_TOKEN";

/**
 * Over --server with credentials, the client of governance acts under
 * delegated authority: ENGRAM_AUTHORITY_TOKEN, which must be a user-sourced
 * credential of the same actor as ENGRAM_TOKEN's, or the server would stamp
 * the acts with another source or refuse them. Undefined when it is not set.
 */
async function authorityClientOf(
  io: Io,
  server: string,
  actorId: string | undefined,
): Promise<EngramClient | undefined> {
  const token = io.env[AUTHORITY_TOKEN_ENV];
  if (token === undefined || token === "") return undefined;
  const fetch = io.fetch ?? ((request: Request) => globalThis.fetch(request));
  const wrap = (f: typeof fetch) => (io.transport ? io.transport(f) : f);
  const client = createEngramClient({ baseUrl: server, fetch: wrap(withToken(fetch, token)) });
  const { data, response } = await client.GET("/api/v1/viewer");
  const answer = data as
    | { viewer?: Actor | null; credential?: boolean; delegate?: boolean; minted?: boolean }
    | undefined;
  const viewer = answer?.viewer;
  if (response.status === 401 || answer === undefined || viewer?.source !== "user")
    throw new UsageError(
      `${AUTHORITY_TOKEN_ENV} must be a user-sourced credential the server at ${server} accepts (engram key create --source user --delegate); the agent's governance acts are made with it under --authority delegated`,
    );
  if (actorId !== undefined && viewer.id !== actorId)
    throw new UsageError(
      `${AUTHORITY_TOKEN_ENV} is a credential of ${viewer.id}, but engram mcp acts as ${actorId}; delegated authority is the same principal's, so give a user-sourced key of ${actorId}`,
    );
  // Card TW62's second review, finding E: a key an agent made for its person
  // is attested delegated already, but every act made with it is named with
  // the plan it was made on, so it is no session's authority key.
  if (answer.minted === true)
    throw new UsageError(
      `${AUTHORITY_TOKEN_ENV} is a key an agent made for ${viewer.id} on a plan: the server attests every act made with it as delegated and names each with that plan, so it is not the session's authority key; create a key marked for delegation with engram key create --keys <file> --as ${viewer.id} --source user --delegate --expires <iso>`,
    );
  // Review finding 3: an auditor must tell a delegated act from a person's, so
  // the key must be marked for delegation; the server attests its events so.
  if (answer.delegate !== true)
    throw new UsageError(
      `${AUTHORITY_TOKEN_ENV} is a user-sourced key of ${viewer.id} that is not marked for delegated acts, so the server would record the agent's governance acts as the person's own; create one with engram key create --keys <file> --as ${viewer.id} --source user --delegate --expires <iso>`,
    );
  return client;
}

export async function mcpCommand(args: string[], io: Io): Promise<number> {
  // Card E8.19: `engram mcp install <harness>` is ./mcp-install.ts.
  if (args[0] === "install")
    return (await import("./mcp-install.ts")).mcpInstallCommand(args.slice(1), io);
  const { values } = parse(args, OPTIONS.mcp, false);
  let port: number | undefined;
  if (values.http !== undefined) {
    port = Number(values.http);
    if (!/^\d+$/.test(values.http) || port > 65_535)
      throw new UsageError(`--http ${values.http} is not a port number`);
  }
  // Condition C7's four tools are a registered condition, whose tag writes the
  // read's filtered count (packages/tag, pinned): the option is not theirs.
  if (values.noninterference === true && values.tools === "c7")
    throw new UsageError(
      "--noninterference shapes the agent profile's answers; condition C7's tools (--tools c7) are a registered condition and keep theirs",
    );
  // Cards GV5 and GV67: memory_guard on the plane's text index unless the store is asked for;
  // over --server the server's own.
  const retrieval = retrievalOf(values.retrieval, serverOf(io, values));
  // Card GV6: the log's durability mode and memory_guard's batch; over --server the server's own.
  const durability = durabilityFlagOf(values.durability, serverOf(io, values));
  const guardBatch = guardBatchOf(values["guard-batch"], serverOf(io, values));
  // Card GV32b: who memory_policy_history shows every change; over --server the server's own.
  const auditScope = auditScopeOf(values["audit-scope"], serverOf(io, values));
  if (guardBatch !== undefined && values.tools === "c7")
    throw new UsageError(
      "--guard-batch builds the agent profile's guard; condition C7's tools (--tools c7) are a registered condition and read as they always have",
    );
  if (retrieval !== undefined && values.tools === "c7")
    throw new UsageError(
      "--retrieval builds the agent profile's guard; condition C7's tools (--tools c7) are a registered condition and read as they always have",
    );
  // Over --server the server's own option shapes the answers (engram serve --noninterference).
  if (values.noninterference === true && serverOf(io, values) !== undefined)
    throw new UsageError(
      "--noninterference shapes the answers of a workspace this process opens; over --server give it to engram serve",
    );
  const authGiven = (Object.keys(AUTH_OPTIONS) as (keyof typeof AUTH_OPTIONS)[]).filter(
    (f) => values[f] !== undefined,
  );
  if (port === undefined && authGiven.length > 0)
    throw new UsageError(
      `${authGiven.map((f) => `--${f}`).join(", ")} apply to --http; over stdio the harness launches the server, and --as names its actor`,
    );
  const auth = port === undefined ? undefined : serveAuth(values, "127.0.0.1", io);
  const authenticated = auth !== undefined && auth.insecureLoopback !== true;
  if (
    authenticated &&
    (values.as !== undefined || values.member !== undefined || values.level !== undefined)
  )
    throw new UsageError(
      "--as, --member and --level name a self-asserted actor; with credentials each session is the actor its credential names (ADR 0042)",
    );
  // Card GV23's fix pass: --stats-reader as engram serve has it, for the
  // sessions of --http with credentials; over stdio and under the waiver the
  // statistics are the launching operator's already, and over --server the
  // named server decides.
  if (values["stats-reader"] !== undefined) {
    if (!authenticated)
      throw new UsageError(
        "--stats-reader names who a credentialed --http transport shows its guard statistics to; over stdio and under --insecure-loopback the operator who launched engram mcp reads them already",
      );
    if (serverOf(io, values) !== undefined)
      throw new UsageError(
        "--stats-reader names this process's readers; with --server the guard statistics are that server's, and engram serve --stats-reader names its readers",
      );
  }
  // Card GV22: admission control of memory_guard across the sessions of
  // --http, as engram serve's (on with its defaults); over stdio one harness
  // launched the process and no guard is refused; over --server the server's.
  if (values["guard-admission"] !== undefined && port === undefined)
    throw new UsageError(
      "--guard-admission applies to --http, whose sessions share one server; over stdio the harness's own process is never refused",
    );
  if (values["guard-admission"] !== undefined && serverOf(io, values) !== undefined)
    throw new UsageError(
      "--guard-admission is this process's; with --server the named server admits its guards (engram serve --guard-admission)",
    );
  const admission =
    port === undefined || serverOf(io, values) !== undefined
      ? undefined
      : guardAdmissionOf(values["guard-admission"]);
  // Card GV34: memory_guard's audience resolves from this key file over
  // stdio and under the waiver; over --http with credentials from those, the
  // ones the transport authenticates its sessions with, read live (a revoked
  // key's actor stops resolving), and over --server from the server's.
  const audienceKeys = audienceKeysOf(values["audience-keys"], serverOf(io, values), values.tools);
  const transportHolds =
    auth === undefined || auth.insecureLoopback === true
      ? undefined
      : audienceDirectory(auth.credentials);
  if (audienceKeys !== undefined && authenticated)
    throw new UsageError(
      "--audience-keys names where an audience resolves with no credentials (stdio, or --http under --insecure-loopback); over --http with credentials memory_guard's audience resolves from them",
    );
  const actor: Actor | undefined = authenticated
    ? undefined
    : buildActor(values, values.owner, "model");
  // The tool profile, its authority and its toolsets (card E8.18).
  const profile = (values.tools ?? "agent") as "agent" | "c7";
  if (profile !== "agent" && profile !== "c7")
    throw new UsageError(`--tools ${profile} is not a profile: agent or c7`);
  if (
    profile === "c7" &&
    (values.authority !== undefined ||
      values.toolsets !== undefined ||
      values["allow-path"] !== undefined)
  )
    throw new UsageError(
      "--authority, --toolsets and --allow-path apply to the agent profile; --tools c7 is condition C7's four tools, always as one model-sourced actor",
    );
  if (
    values.authority !== undefined &&
    values.authority !== "delegated" &&
    values.authority !== "model"
  )
    throw new UsageError(`--authority ${values.authority} is not delegated or model`);
  if (authenticated && values.authority === "delegated")
    throw new UsageError(
      "--authority delegated is not offered over --http with credentials yet: each session is its credential's actor, with source model (backlog row \"Delegated authority over the MCP's HTTP transport\"); use stdio, or --server with ENGRAM_AUTHORITY_TOKEN",
    );
  let authority: Authority =
    profile === "c7" || authenticated ? "model" : ((values.authority ?? "delegated") as Authority);
  const toolsets =
    values.toolsets === undefined
      ? undefined
      : values.toolsets
          .split(",")
          .map((t) => t.trim())
          .filter((t) => t !== "");
  // The toolsets of the built-in tools and of the tools the CLI supplies
  // (mcp-tools.ts), card E8.20's bound to this launch: its Io, its workspace
  // flags and its --allow-path folders.
  const extraTools = mcpExtraTools({
    io,
    flags: {
      db: values.db,
      policy: values.policy,
      store: values.store,
      root: values.root,
      owner: values.owner,
      importValidFrom: values["import-valid-from"],
      server: serverOf(io, values),
      ...(toolsets === undefined ? {} : { toolsets }),
      // Card GV31's second fix pass: the CLI's tools that answer from the
      // whole log are refused, or stripped, under the option (CliTool.disclosure).
      ...(values.noninterference === true ? { noninterference: true } : {}),
      // Card GV6's review: the session's own durability, which engram_doctor states.
      ...(durability === undefined ? {} : { durability }),
    },
    allowPaths: values["allow-path"] ?? [],
  });
  const known = toolsetsOf(extraTools);
  const unknownSet = (toolsets ?? []).filter((t) => !known.includes(t));
  if (unknownSet.length > 0)
    throw new UsageError(
      `--toolsets ${unknownSet.join(",")}: no such toolset; the toolsets are ${known.join(", ")}`,
    );
  // Review finding 9: the fallback is said as it is over --server.
  if (authenticated && profile === "agent" && values.authority === undefined)
    io.err(
      "engram mcp: over --http with credentials each session is its credential's actor with source model, so governance acts are made with source model (--authority model); serve over stdio, or --server with ENGRAM_AUTHORITY_TOKEN, to delegate them\n",
    );
  let opened: LocalWorkspace | undefined;
  const conn = connect(
    io,
    values,
    () => ({
      store: values.store,
      root: values.root,
      owner: values.owner,
      importValidFrom: checkTime("--import-valid-from", values["import-valid-from"]),
      policy: values.policy,
      db: values.db,
      requireStore: false,
      // Card GV1's fix pass, finding 6: a session over stdio or --http adopts
      // its store in the background for as long as it lives, as engram serve
      // does, the loop started here at open, outside any request.
      adoption: {
        now: io.now,
        onRefused: adoptionRefusedReporter({ label: "engram mcp", err: io.err }),
        onError: adoptionFailureReporter({
          label: "engram mcp",
          err: io.err,
          now: io.now,
          decisions: () => undefined,
          store: () => opened?.store,
          failures: () => opened?.adoption?.stats().failures ?? 0,
        }),
      },
      // Card GV31's fix pass: the declared fields removed from every route's
      // answer, so from every agent profile tool's, over stdio and --http
      // alike, as engram serve --noninterference; the CLI's own tools are
      // classed, refused or stripped by their disclosure (tools/noninterference.ts).
      ...(values.noninterference === true ? { responses: { noninterference: true } } : {}),
      // Card GV67: condition C7's tools, a registered condition with no
      // guard, name the plane they have always run on; the agent profile's
      // memory_guard finds its candidates by the text index unless told.
      ...(values.tools === "c7"
        ? { retrieval: "store" as const, storeCheck: "list" as const }
        : retrieval === undefined
          ? {}
          : { retrieval }),
      // Card GV6: the durability mode and memory_guard's batch, when asked.
      ...(durability === undefined ? {} : { durability }),
      ...(guardBatch === undefined ? {} : { guardBatch }),
      // Card GV32b: the open records a policy change, named for --as (else
      // the process principal); every event names the policy's sha256.
      governance: {
        actor: () => values.as,
        now: () => io.now(),
        ...(auditScope === undefined ? {} : { auditScope }),
      },
      // Card GV34: where memory_guard's audience ids resolve: the transport's
      // credentials, else the key file named.
      ...(transportHolds === undefined ? {} : { audienceDirectory: transportHolds }),
      ...(audienceKeys === undefined ? {} : { audienceKeys }),
      // Card GV21: over --http the MCP server serves the log, one writer under its lease.
      ...(port === undefined
        ? {}
        : {
            lease: {
              holder: `engram mcp --http pid ${process.pid}`,
              at: io.now,
              onLost: (words) => io.err(`engram mcp: ${words}\n`),
            },
          }),
    }),
    (ws) => {
      opened = ws;
      ws.open();
    },
    // Card GV23: this process's guards are the MCP server's; a session over
    // --http is told apart by its attestation (mcp_http), and with
    // credentials reads the guard statistics only as a --stats-reader actor.
    {
      surface: "mcp_stdio",
      ...(values["stats-reader"] === undefined ? {} : { statsReaders: values["stats-reader"] }),
      ...(admission === undefined ? {} : { admission }),
    },
  );
  // Card GV32b: over --http with credentials, the memberships they configure
  // are watched and recorded as engram serve records them.
  let watch: MembershipWatch | undefined;
  try {
    const named = serverOf(io, values);
    let authorityClient: EngramClient | undefined;
    if (named !== undefined) {
      const credentialed = await modelSourced(conn.client, named, actor);
      if (credentialed && authority === "delegated" && conn.server !== undefined) {
        authorityClient = await authorityClientOf(io, conn.server, actor?.id);
        if (authorityClient === undefined) {
          if (values.authority === "delegated")
            throw new UsageError(
              `--authority delegated over --server with credentials needs ${AUTHORITY_TOKEN_ENV}, a user-sourced key of the same actor (engram key create --source user)`,
            );
          // The default falls back, and says so: governance stays the model's.
          authority = "model";
          io.err(
            `engram mcp: ${AUTHORITY_TOKEN_ENV} is not set, so governance acts are made with source model (--authority model); set it to a user-sourced key of the same actor to delegate them\n`,
          );
        }
      }
    }
    const makeServer = (held?: Actor) => {
      const who = held ?? actor;
      if (who === undefined) throw new Error("an authenticated MCP session has no credential");
      return createMcpServer({
        client: conn.client,
        actor: who,
        now: io.now,
        newId: io.newId,
        tools: profile,
        authority,
        ...(profile === "agent" && extraTools.length > 0 ? { extraTools } : {}),
        ...(authorityClient === undefined ? {} : { authorityClient }),
        ...(toolsets === undefined ? {} : { toolsets }),
        // A served transport under the waiver believes the launch actor (ADR 0046, decision 7).
        selfAsserted: auth?.insecureLoopback === true,
        // Card L6's tool, off unless asked for: the four tools are condition C7's.
        supersede: values.supersede === true,
        // Card E2.17's tool, off unless asked for, for the same reason.
        whyNot: values["why-not"] === true,
        // Card E8.8's approval tools, off unless asked for, for the same reason.
        review: values.review === true,
      });
    };
    if (port === undefined || auth === undefined) {
      if (io.stdin === undefined || io.stdout === undefined)
        throw new UsageError("engram mcp over stdio needs standard input and output");
      await serveStdio(
        makeServer(),
        io.stdin as NodeJS.ReadableStream & import("node:stream").Readable,
        io.stdout as NodeJS.WritableStream & import("node:stream").Writable,
        io.stop,
      );
      return 0;
    }
    if (opened !== undefined && auth.insecureLoopback !== true) {
      watch = watchMemberships(opened, auth.credentials, {
        now: () => io.now(),
        onError: (e) =>
          io.err(
            `engram mcp: a membership reread failed: ${e instanceof Error ? e.message : String(e)}\n`,
          ),
      });
      await watch?.start();
    }
    const server = await serveHttp(makeServer, {
      port,
      auth,
      // The clock engram serve judges its credentials at, not a second one.
      clock: io.now,
      ...(actor === undefined ? {} : { asserted: actor.id }),
    });
    io.err(
      actor === undefined
        ? `engram mcp: streamable HTTP on ${server.url}, authenticated, resource ${server.resource}; each session as its credential's actor${admissionWords(admission)}\n`
        : `engram mcp: streamable HTTP on ${server.url} as ${actor.id} (insecure loopback: the actor is self-asserted)${admissionWords(admission)}\n`,
    );
    const limits = auth.insecureLoopback === true ? undefined : auth.credentials.limits;
    const stopReport = everyMinute(refusalReport("engram mcp", io.err, admission, limits));
    const notice = unnamedProxyNotice({
      host: "127.0.0.1",
      keys: values.keys !== undefined,
      resource: values.resource,
      trustedProxy: values["trusted-proxy"],
    });
    if (notice !== undefined) io.err(`engram mcp: ${notice}\n`);
    await new Promise<void>((done) => {
      if (io.stop === undefined) return;
      if (io.stop.aborted) done();
      else io.stop.addEventListener("abort", () => done(), { once: true });
    });
    await server.close();
    stopReport();
    return 0;
  } finally {
    await watch?.stop();
    conn.close();
  }
}

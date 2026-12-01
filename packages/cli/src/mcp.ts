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
// Card E8.8: --review lists the approval tools. Over --server (or
// ENGRAM_SERVER_URL) the MCP server starts only when the credential it sends
// is model-sourced (modelSourced, review finding E8.8-3 and its follow-up), so
// every call keeps source model over HTTP too, and an agent's approval is the
// plane's deny there as in process.
import type { Actor } from "@engram/core";
import { createMcpServer, serveHttp, serveStdio } from "@engram/mcp";
import type { EngramClient } from "@engram/sdk";
import { parse } from "./commands.ts";
import { connect, serverOf } from "./connect.ts";
import { AUTH_OPTIONS, OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import { serveAuth } from "./serve.ts";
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
): Promise<void> {
  const { data, response } = await client.GET("/api/v1/viewer");
  if (response.status === 401)
    throw new UsageError(
      `the server at ${server} needs a credential and ENGRAM_TOKEN gives none it accepts; every MCP call must be made with source model, so ${MODEL_KEY}`,
    );
  if (data === undefined)
    throw new Error(`the server at ${server} answered ${response.status} to GET /api/v1/viewer`);
  // The generated client does not validate answers: only an explicit false is the waiver.
  const credential = (data as { credential?: unknown }).credential;
  if (credential === false) return;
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
}

export async function mcpCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS.mcp, false);
  let port: number | undefined;
  if (values.http !== undefined) {
    port = Number(values.http);
    if (!/^\d+$/.test(values.http) || port > 65_535)
      throw new UsageError(`--http ${values.http} is not a port number`);
  }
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
  const actor: Actor | undefined = authenticated
    ? undefined
    : buildActor(values, values.owner, "model");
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
    }),
    (ws) => ws.open(),
  );
  try {
    const named = serverOf(io, values);
    if (named !== undefined) await modelSourced(conn.client, named, actor);
    const makeServer = (held?: Actor) => {
      const who = held ?? actor;
      if (who === undefined) throw new Error("an authenticated MCP session has no credential");
      return createMcpServer({
        client: conn.client,
        actor: who,
        now: io.now,
        newId: io.newId,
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
    const server = await serveHttp(makeServer, {
      port,
      auth,
      ...(actor === undefined ? {} : { asserted: actor.id }),
    });
    io.err(
      actor === undefined
        ? `engram mcp: streamable HTTP on ${server.url}, authenticated, resource ${server.resource}; each session as its credential's actor\n`
        : `engram mcp: streamable HTTP on ${server.url} as ${actor.id} (insecure loopback: the actor is self-asserted)\n`,
    );
    await new Promise<void>((done) => {
      if (io.stop === undefined) return;
      if (io.stop.aborted) done();
      else io.stop.addEventListener("abort", () => done(), { once: true });
    });
    await server.close();
    return 0;
  } finally {
    conn.close();
  }
}

// A gateway for the tests (card GV36): credentials for dana (a key), the
// agent (a key) and eve (a token), over an in-memory log holding dana's team
// note and her own, with the upstream scripted and the clock injected.
import { createFakeAdapter } from "@engram/adapters";
import { loadPreset, type MemoryItem, migrate, openSqlite, type PlaneDeps } from "@engram/core";
import { type AppAuth, attestingDb, type Workspace, workspaceOf } from "@engram/server";
import { credentials, DANA, tempDir } from "../../server/test/auth-helpers.ts";
import { BASE, id, itemFor, NOW, PORT } from "../../server/test/helpers.ts";
import { createGateway, type GatewayOptions } from "../src/app.ts";
import type { Meta } from "../src/meta.ts";
import { createUpstream, type UpstreamOptions } from "../src/upstream.ts";
import { fakeUpstream, type Script } from "./fake-upstream.ts";

export { AGENT, DANA, EVE } from "../../server/test/auth-helpers.ts";
export { BASE, NOW, PORT } from "../../server/test/helpers.ts";

export const TEAM = "the release freeze starts monday nonce-team-71";
export const OWN = "dana's own release freeze notes nonce-own-72";
export const TEAM_ID = id(501);
export const OWN_ID = id(502);
export const UPSTREAM_KEY = "sk-upstream-9f2c41d7e0";

export interface GatewayTestOptions extends Partial<Omit<GatewayOptions, "upstream" | "auth">> {
  script?: Script;
  auth?: "credentials" | "waiver";
  /** The plane's clock once the log is seeded. */
  timer?: () => number;
  upstream?: Partial<UpstreamOptions>;
  deps?: Partial<PlaneDeps>;
  /** The workspace's response options (card GV31). */
  responses?: Workspace["responses"];
}

/** One set of credentials for a file's tests, since making and first checking a key runs scrypt. */
let held: ReturnType<typeof credentials> | undefined;

export async function testGateway(options: GatewayTestOptions = {}) {
  const { script, auth: how, timer: after, upstream, deps, responses, ...rest } = options;
  held ??= tempDir().then(credentials);
  const { creds, keys, iss } = await held;
  const raw = openSqlite(":memory:");
  migrate(raw);
  const db = attestingDb(raw);
  let n = 0;
  let timer = () => performance.now();
  const workspace: Workspace = workspaceOf({
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => id(++n),
    timer: () => timer(),
    // As engram gateway opens it: a question asked in a sentence matches by its words.
    retrieval: { pipeline: "index" },
    ...deps,
  });
  if (responses !== undefined) workspace.responses = responses;
  for (const item of [
    itemFor(1, { scope: "team:platform", content: TEAM }),
    itemFor(2, { content: OWN }),
  ]) {
    const { event } = await workspace.plane.write(DANA, item as unknown as MemoryItem, NOW);
    if (event.decision !== "allow") throw new Error(`seed: ${event.reason}`);
  }
  if (after !== undefined) timer = after;
  const up = await fakeUpstream(script ?? { say: ["Hello", " there."] });
  const auth: AppAuth =
    how === "waiver"
      ? { mode: "insecure-loopback" }
      : { mode: "credentials", credentials: creds, resource: BASE };
  const errors: unknown[] = [];
  const gateway = createGateway(workspace, {
    mode: "annotate",
    port: PORT,
    now: () => NOW,
    deadline_ms: 60_000,
    admission: false,
    onError: (e) => errors.push(e),
    ...rest,
    auth,
    upstream: createUpstream({ url: up.url, key: UPSTREAM_KEY, ...upstream }),
  });
  const events = () => Number(raw.prepare("SELECT count(*) AS n FROM events").get()?.n);
  /** Sends a raw body as dana unless `token` says otherwise (null: no credential). */
  const send = (
    body: string,
    o: { token?: string | null; headers?: Record<string, string>; signal?: AbortSignal } = {},
  ) =>
    gateway.fetch(
      new Request(`${BASE}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(o.token === null ? {} : { authorization: `Bearer ${o.token ?? keys.dana}` }),
          ...o.headers,
        },
        body,
        ...(o.signal === undefined ? {} : { signal: o.signal }),
      }),
    );
  /** A question as a chat request. */
  const ask = (over: Record<string, unknown> = {}, o: Parameters<typeof send>[1] = {}) =>
    send(
      JSON.stringify({
        model: "scripted",
        messages: [
          { role: "system", content: "Be brief." },
          { role: "user", content: "when is the release freeze" },
        ],
        ...over,
      }),
      o,
    );
  return { gateway, up, keys, iss, creds, db: raw, workspace, events, errors, send, ask };
}

/** A whole reply. */
export interface Completion {
  id: string;
  model: string;
  choices: { index: number; message: Record<string, unknown>; finish_reason: string }[];
  usage?: Record<string, number>;
  engram: Meta;
}

/** A streamed reply: its events' data, the text they add up to and the gateway's metadata. */
export function readStream(text: string) {
  const data = text
    .split("\n\n")
    .filter((e) => e.startsWith("data: "))
    .map((e) => e.slice(6));
  const chunks = data
    .filter((d) => d !== "[DONE]")
    .map(
      (d) =>
        JSON.parse(d) as {
          id?: string;
          model?: string;
          choices?: { delta: { content?: string }; finish_reason: string | null }[];
          engram?: Meta;
          error?: { code: string; message: string };
        },
    );
  return {
    data,
    chunks,
    content: chunks.map((c) => c.choices?.[0]?.delta.content ?? "").join(""),
    meta: chunks.find((c) => c.engram !== undefined)?.engram,
    error: chunks.find((c) => c.error !== undefined)?.error,
    done: data.at(-1) === "[DONE]",
  };
}

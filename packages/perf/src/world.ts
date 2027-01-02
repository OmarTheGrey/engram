// The prepared world an entry's example runs in (card GV59a). An example
// names what it acts on by a word that begins with `$` ($item, $read,
// $signingKey): WORLD says what each is, `prepareWorld` makes them all in a
// workspace through Engram's own surfaces, and `fill` puts the values in.
// Card GV59b's harness loads its seeded items and events first and prepares
// the world on top, so the same examples run at every size; the tests prepare
// it on an empty log.
//
// Nothing here is timed and nothing is a benchmark: the content is invented,
// every id is fresh, and every file is made inside the folder given.
import { generateKeyPairSync, sign } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type Io, run, uuidv7 } from "@engram/cli";
import {
  type Actor,
  appendEvent,
  loadPreset,
  type MemoryItem,
  strictContentHash,
} from "@engram/core";
import { answerFields, createMcpServer } from "@engram/mcp";
import { createEngramClient } from "@engram/sdk";
import { createApp, openWorkspace } from "@engram/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { generateIdentity, identityToRecipient } from "age-encryption";
import type { Json, Log } from "./entry.ts";

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/** What each `$name` of an example is. A name not here fails the inventory's test. */
export const WORLD = {
  // Values.
  uuid: "a fresh UUIDv7, another at every use",
  now: "the time the call is made",
  later: "a time 30 days ahead",
  past: "a time a year back",
  hash: "the sha256 a written item states for its provenance",
  // Actors, whole.
  dana: "dana, source user: person:dana, team:x, role:lead",
  danaAgent: "dana's agent: the same principal and memberships, source model",
  sam: "sam, source user: person:sam, team:x",
  // Items of dana's.
  item: "an active item of dana's, the release freeze",
  shared: "an active item of dana's, granted to sam",
  candidate: "an imported candidate in dana's person scope",
  versioned: "an item of dana's written twice, so it has two versions",
  old: "the older of two items about one fact",
  new: "the newer, whose lineage names $old",
  decision: "a decision dana stated, granted to sam, on which $held rests",
  guess: "a profile fact dana's agent wrote, not yet confirmed",
  voice: "dana's voice profile",
  procedure: "a procedural candidate of dana's agent",
  replay: "a replay of $procedure on held-out tasks that passes",
  replayFile: "the same, as a file",
  // Items of the team's.
  queued: "a team item of sam's waiting for a reviewer",
  source: "the provenance ref two team items cite",
  // Reads and events.
  read: "the read id of a read dana made of everything she may read",
  askRead: "the read id of sam's ask of dana's twin",
  finding: "an open lint finding dana may resolve",
  conflict: "an open contradiction between two team items",
  // Requests and marks.
  ask: "a question sam asked dana, unanswered",
  held: "an answer of dana's twin held for her",
  mark: "a mark that holds every answer resting on a decision of dana's",
  optOut: "a consent opt-out dana declared",
  agentOptOut: "one her agent declared, not yet seen",
  withhold: "a withhold dana set on a facet",
  notice: "an act of dana's agent, not yet seen",
  batch: "the id of an ingest batch of dana's",
  batchPlan: "the plan code of approving $batch",
  batchPlanned: "what that plan names: each item, its version and target",
  facetPlan: "the plan code of granting a facet to sam until $later",
  facetPlanned: "what that plan names: each fact and its version",
  // Files.
  dir: "the world's own folder, the project a command runs in",
  out: "a folder for what a command writes",
  home: "the home folder",
  db: "the event log",
  policy: "its policy file: medium, with approval routes and one purpose",
  mem: "the store's folder of memory files",
  keys: "an API key file: dana's, her agent's and sam's",
  keyId: "the id of an active key in $keys: dana's own",
  passphrase: "a file holding a passphrase",
  signingKey: "an Ed25519 private key",
  publicKey: "its public key",
  operatorKey: "the operator key ENGRAM_OPERATOR_KEY names",
  plainDb: "a log of dana's that holds no question and no memory file Engram did not write",
  plainMem: "its store's folder",
  shredDb: "a log under erasure.mode shred, its keys wrapped under $operatorKey",
  shredPolicy: "that log's policy",
  shredMem: "its store's folder",
  erasedDb: "a log one person was erased from",
  erasedMem: "its store's folder",
  receipt: "the signed receipt of that erasure",
  unseenDb: "where a log is made that has not seen $mem",
  olderDb: "where a log of the version before this one is made",
  recipient: "an age recipient, whose identity is kept nowhere",
  bundle: "an exported bundle",
  claudeMemory: "a pasted Claude memory list",
  report: "a signed audit report of $db",
  checkpoint: "a signed checkpoint of $db kept outside it",
  workload: "a recorded workload for the simulator, as a file",
  workloadBody: "the same workload, whole",
  suite: "a policy suite, as a file",
  strict: "the strict preset, whole",
  sessions: "a folder of harness sessions and exports, staged already as $batch",
  unstaged: "another, of which nothing is staged",
  voiceFile: "a voice profile, as a file",
  draft: "a draft mail, as a file",
  // Of the store at hand, which the harness writes a record to first.
  ref: "the ref of a record in the store",
  digest: "that record's digest, as a conditional delete compares it",
  stored: "that record, as the store's list returns it",
  // Credentials, made for this world alone: never printed, never committed.
  danaKey: "dana's API key itself, whose hash is in $keys",
  samKey: "sam's",
  issuer: "the issuer of $danaToken, a name and no address",
  jwks: "its public keys, as a JWKS file",
  subjects: "which of its subjects is which actor, as a file",
  danaToken: "a signed token of dana's, good for 30 days",
  // Reached over a socket: a harness starts them.
  server: "the address of the entry's own server (Entry.server)",
  upstream:
    "the base URL of a scripted model behind the gateway (./upstream.ts), which also takes spans",
} as const;
export type WorldName = keyof typeof WORLD;

export type Values = Readonly<Partial<Record<WorldName, Json>>>;

/** Every log the world has a place for: its own, and two a task makes. */
export type Place = Log | "unseen" | "older";

/** The world's four logs, as a command's flags name them (Entry.log). */
export const LOGS = {
  main: { db: "$db", policy: "$policy", root: "$mem" },
  plain: { db: "$plainDb", policy: "$policy", root: "$plainMem" },
  shred: { db: "$shredDb", policy: "$shredPolicy", root: "$shredMem" },
  erased: { db: "$erasedDb", policy: "$policy", root: "$erasedMem" },
} as const satisfies Readonly<Record<Log, Record<string, string>>>;

/** Dana's flags when a command takes memberships: her person scope is not enough for the team's. */
export const DANA_MEMBER = ["person:dana", "team:x", "role:lead"] as const;

export const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: [...DANA_MEMBER],
  source: "user",
};
export const DANA_AGENT: Actor = { ...DANA, source: "model" };
export const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam", "team:x"],
  source: "user",
};

const NAME = /\$([a-z][A-Za-z]*)/g;

/** The world's names an example uses, wherever they stand in it. */
export function namesIn(value: unknown): string[] {
  const text = JSON.stringify(value) ?? "";
  return [...new Set([...text.matchAll(NAME)].map((m) => m[1] as string))];
}

/**
 * `value` with every `$name` replaced: a string that is one name and nothing
 * else becomes the value itself (an actor, a workload), a name inside a
 * longer string its text. A name the world lacks throws.
 */
export function fill<T>(value: T, values: Values): T {
  const of = (name: string): Json => {
    if (name === "uuid") return uuidv7();
    if (name === "now") return new Date().toISOString();
    const v = values[name as WorldName];
    if (v === undefined) throw new Error(`$${name} is not in this world`);
    return v;
  };
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      const whole = /^\$([a-z][A-Za-z]*)$/.exec(v);
      if (whole !== null) return of(whole[1] as string);
      return v.replace(NAME, (_all, name: string) => String(of(name)));
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v !== null && typeof v === "object")
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(value) as T;
}

/** The world's policy: the medium preset, the team's writes reviewed, a queue for them and for held answers. */
export function worldPolicy(erasure?: "shred"): Record<string, unknown> {
  const medium = loadPreset("medium");
  return {
    ...medium,
    id: erasure === undefined ? "perf.world" : "perf.shred",
    write: medium.write.map((r) => (r.scope === "team" ? { ...r, requires_review: true } : r)),
    approval: {
      routes: [
        { scope: "team", approvers: ["role:lead"], expires_after: 30 * 86_400 },
        { scope: "person", approvers: ["owner"], expires_after: 30 * 86_400 },
      ],
    },
    purposes: { list: ["support"] },
    ...(erasure === undefined ? {} : { erasure: { mode: erasure } }),
  };
}

export interface World {
  dir: string;
  env: Readonly<Record<string, string>>;
  values: Values;
  /** The clock every in-process example reads: the wall clock when it was prepared. */
  now: string;
  /** `none` for a workspace opened with no store beside its log (card GV59b). */
  store?: "none";
}

/** The options that name one of a world's logs, its policy and its store, when it has one. */
export function placesOf(world: Pick<World, "values" | "store">, log: Log) {
  const { root, ...places } = fill(LOGS[log], world.values) as {
    db: string;
    policy: string;
    root: string;
  };
  return world.store === "none" ? places : { ...places, root };
}

export interface Ran {
  code: number;
  out: string;
  err: string;
}

/** Runs `engram <argv>` in this process on the world, as packages/cli/src/main.ts would. */
export async function engram(
  world: Pick<World, "dir" | "env">,
  argv: readonly string[],
  more: Partial<Io> = {},
): Promise<Ran> {
  let out = "";
  let err = "";
  const code = await run([...argv], {
    out: (s) => {
      out += s;
    },
    err: (s) => {
      err += s;
    },
    cwd: world.dir,
    home: join(world.dir, "home"),
    now: () => new Date().toISOString(),
    newId: () => uuidv7(),
    env: world.env,
    nodeVersion: process.versions.node,
    repo: REPO,
    ...more,
  });
  return { code, out, err };
}

/** The app of an engram serve over the world, in process, and its generated client. */
export function served(
  world: Pick<World, "dir" | "env" | "values" | "store">,
  now: () => string,
  log: Log = "main",
) {
  const workspace = openWorkspace({
    ...placesOf(world, log),
    owner: "dana",
    cwd: world.dir,
    home: join(world.dir, "home"),
    env: world.env,
    newId: () => uuidv7(),
    audienceKeys: join(world.dir, "keys.json"),
    governance: { now },
  });
  workspace.open();
  const app = createApp(workspace, { port: 7313, now });
  const client = createEngramClient({
    baseUrl: "http://127.0.0.1:7313",
    fetch: async (request) => app.fetch(request),
  });
  return { workspace, app, client, close: () => workspace.close() };
}

/** An MCP client on the agent profile as dana under delegated authority, over a served world. */
export async function session(client: ReturnType<typeof served>["client"], now: () => string) {
  const [there, here] = InMemoryTransport.createLinkedPair();
  await createMcpServer({
    client,
    actor: { ...DANA_AGENT, memberships: [...DANA_MEMBER] },
    now,
    newId: () => uuidv7(),
    tools: "agent",
  }).connect(there);
  const mcp = new Client({ name: "engram-perf", version: "0" });
  await mcp.connect(here);
  /** Calls a tool, and again with its token when it answers with a plan. */
  const act = async (name: string, args: Record<string, unknown>) => {
    const call = async (a: Record<string, unknown>) =>
      (await mcp.callTool({ name, arguments: a })) as {
        content: { text?: string }[];
        isError?: boolean;
        structuredContent?: Record<string, unknown>;
      };
    const first = await call(args);
    const answer =
      answerFields(first)?.outcome === "plan"
        ? await call({ ...args, confirm: answerFields(first)?.confirm })
        : first;
    const text = answer.content.map((c) => c.text ?? "").join("\n");
    if (answer.isError === true) throw new Error(`${name}: ${text}`);
    return { text, structured: answerFields(answer) ?? {} };
  };
  return { mcp, act, close: () => mcp.close() };
}

/** An ES256 token of `subject` until `expires`, and the public key it is checked with; the private one is dropped here. */
function tokenOf(issuer: string, subject: string, expires: Date) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const seconds = (ms: number) => Math.floor(ms / 1000);
  const claims = {
    ...{ iss: issuer, sub: subject, aud: "engram" },
    ...{ iat: seconds(Date.now()), exp: seconds(expires.getTime()) },
  };
  const body = `${part({ alg: "ES256", typ: "JWT", kid: "perf" })}.${part(claims)}`;
  const signature = sign("sha256", Buffer.from(body), {
    key: privateKey,
    dsaEncoding: "ieee-p1363",
  });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "perf", alg: "ES256", use: "sig" };
  return { token: `${body}.${signature.toString("base64url")}`, jwk };
}

const fixture = (...path: string[]) => join(REPO, "fixtures", ...path);

/** An item as a caller assembles it, for `actor`; the plane sets what it does not trust. */
export function itemOf(actor: Actor, content: Json, more: Record<string, unknown> = {}) {
  return {
    id: uuidv7(),
    class: "semantic",
    scope: actor.id,
    owner: actor.id,
    content,
    provenance: {
      kind: actor.source ?? "user",
      ref: "perf:world",
      hash: strictContentHash(content as MemoryItem["content"]),
      actor: actor.id,
    },
    confidence: 0.9,
    valid_from: "2026-01-01T00:00:00.000Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
    ...more,
  };
}

/**
 * Makes every `$name` of WORLD but the last few in `dir`, whose
 * engram.db, when it is there already, is the seeded log the world is made
 * on. Throws on the first step that is not answered as it should be.
 */
export async function prepareWorld(
  dir: string,
  /** Where each log is, by its name: a `postgres://` address; a SQLite file in `dir` when absent. */
  place: (log: Place) => string | undefined = () => undefined,
): Promise<World> {
  const at = (...path: string[]) => join(dir, ...path);
  const logAt = (log: Place) => place(log) ?? at(log === "main" ? "log" : log, "engram.db");
  // Each log in a folder of its own: a key kept in a log's folder is refused.
  const folders = ["home", "out", "mem", "sessions", "unstaged", "log", "unseen", "older"];
  for (const d of [...folders, "plain", "shred", "erased"]) mkdirSync(at(d), { recursive: true });
  const env = { ENGRAM_OFFLINE: "1", ENGRAM_OPERATOR_KEY: at("home", "operator.key") };
  const now = new Date();
  const later = new Date(now.getTime() + 30 * 86_400_000).toISOString();
  const clock = () => new Date().toISOString();
  const values: Record<string, Json> = {
    later,
    past: new Date(now.getTime() - 365 * 86_400_000).toISOString(),
    hash: `sha256:${"0".repeat(64)}`,
    dana: DANA as unknown as Json,
    danaAgent: DANA_AGENT as unknown as Json,
    sam: SAM as unknown as Json,
    dir,
    out: at("out"),
    home: at("home"),
    db: logAt("main"),
    plainDb: logAt("plain"),
    plainMem: at("mem-plain"),
    shredDb: logAt("shred"),
    shredMem: at("mem-shred"),
    erasedDb: logAt("erased"),
    erasedMem: at("mem-erased"),
    unseenDb: logAt("unseen"),
    olderDb: logAt("older"),
    policy: at("policy.json"),
    mem: at("mem"),
    keys: at("keys.json"),
    operatorKey: at("home", "operator.key"),
    sessions: at("sessions"),
    unstaged: at("unstaged"),
    issuer: "https://issuer.invalid/engram-perf",
    recipient: await identityToRecipient(await generateIdentity()),
  };
  const world = { dir, env, values: values as Values };
  const put = (name: WorldName, file: string, text: string) => {
    writeFileSync(at(file), text);
    values[name] = at(file);
  };
  const cli = async (...argv: string[]): Promise<string> => {
    const r = await engram(world, argv);
    if (r.code !== 0) throw new Error(`engram ${argv.join(" ")}: exit ${r.code}: ${r.err}${r.out}`);
    return r.out;
  };

  // Files.
  writeFileSync(at("policy.json"), JSON.stringify(worldPolicy()));
  put("shredPolicy", "shred.json", JSON.stringify(worldPolicy("shred")));
  put("passphrase", "passphrase.txt", "a passphrase for the measured export\n");
  const keyPair = generateKeyPairSync("ed25519");
  put(
    "signingKey",
    "signing.pem",
    keyPair.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  );
  put(
    "publicKey",
    "public.pem",
    keyPair.publicKey.export({ type: "spki", format: "pem" }).toString(),
  );
  for (const [name, from] of [
    ["claudeMemory", fixture("imports", "claude-memory.txt")],
    ["workload", fixture("workloads", "e8-9-two-presets.json")],
    ["suite", join(REPO, "packages/core/policies/tests/medium.yaml")],
  ] as const)
    put(name, from.replaceAll("\\", "/").split("/").at(-1) as string, readFileSync(from, "utf8"));
  values.workloadBody = JSON.parse(readFileSync(values.workload as string, "utf8")) as Json;
  values.strict = loadPreset("strict") as unknown as Json;
  for (const d of readdirSync(fixture("ingest", "sessions")).filter((x) => x !== "unknown"))
    cpSync(fixture("ingest", "sessions", d), at("sessions", d), { recursive: true });
  // The same exports in other words, so that nothing of them is staged already.
  for (const d of ["chatgpt-export", "claude-export"]) {
    mkdirSync(at("unstaged", d));
    const text = readFileSync(fixture("ingest", "sessions", d, "conversations.json"), "utf8");
    writeFileSync(at("unstaged", d, "conversations.json"), text.replaceAll(/\bthe\b/g, "that"));
  }
  // What a person's harnesses keep, for discover to find.
  for (const d of [".claude", ".codex"])
    cpSync(fixture("harness", "home", d), at("home", d), { recursive: true });
  put("draft", "draft.txt", "Hi Sam, the numbers come on Thursday.\n");
  put(
    "voiceFile",
    "voice.json",
    JSON.stringify({ habits: ["Keeps emails short, two or three sentences."] }),
  );
  for (const [i, text] of [
    "Hi Sam, thanks for the notes. I will have the numbers to you by Thursday. Thanks, Dana",
    "Hi Priya, a short one: the review moved to Monday, so please plan for that. Thanks, Dana",
    "Hi Leo, agreed. Let us keep the plan as it is and look again in January. Thanks, Dana",
    "Hi all, a quick note on the rota: I am out on Friday, so Sam has the queue. Thanks, Dana",
    "Hi Mo, good catch. I have fixed the table and left the rest as it was. Thanks, Dana",
  ].entries())
    writeFileSync(at(`mail_${i}.txt`), `${text}\n`);
  for (const [i, text] of ["Dana leads the platform team.", "The runbook is in docs."].entries())
    writeFileSync(
      at("mem", `note_${i}.md`),
      `---\nname: note-${i}\ndescription: a note\ntype: user\n---\n\n${text}\n`,
    );

  // Keys.
  for (const [as, source, member] of [
    ["person:dana", "user", DANA_MEMBER],
    ["person:dana", "model", DANA_MEMBER],
    ["person:sam", "user", SAM.memberships],
  ] as const) {
    const made = JSON.parse(
      await cli(
        ...["key", "create", "--keys", at("keys.json"), "--as", as, "--source", source],
        ...["--expires", later, "--json"],
        ...member.flatMap((m) => ["--member", m]),
      ),
    ) as { key: string; id: string };
    if (source !== "user") continue;
    values[as === "person:dana" ? "danaKey" : "samKey"] = made.key;
    if (as === "person:dana") values.keyId = made.id;
  }
  const token = tokenOf(values.issuer as string, "dana", new Date(later));
  values.danaToken = token.token;
  put("jwks", "jwks.json", JSON.stringify({ keys: [token.jwk] }));
  put(
    "subjects",
    "subjects.json",
    JSON.stringify({
      version: 1,
      subjects: [{ issuer: values.issuer, subject: "dana", actor: DANA }],
    }),
  );
  if (!existsSync(at("home", "operator.key")))
    await cli("operator-key", "create", "--out", at("home", "operator.key"));

  // The log is opened under another policy first, so its history holds a change.
  await cli(
    ...["write", "--content", "The first note, under the medium preset."],
    ...["--db", logAt("main"), "--policy", "medium", "--root", at("mem"), "--owner", "dana"],
  );

  // Everything of the log's, through the served app and an agent's session.
  const { workspace, client, app, close } = served(world, clock);
  const agent = await session(client, clock);
  const post = async (path: string, body: unknown): Promise<Record<string, unknown>> => {
    const r = await app.fetch(
      new Request(`http://127.0.0.1:7313/api/v1${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", host: "127.0.0.1:7313" },
        body: JSON.stringify(body),
      }),
    );
    const answer = (await r.json()) as Record<string, unknown>;
    if (r.status !== 200) throw new Error(`POST ${path}: ${r.status} ${JSON.stringify(answer)}`);
    return answer;
  };
  /** Writes an item as `actor` and answers its id. */
  const write = async (actor: Actor, content: Json, more: Record<string, unknown> = {}) => {
    const item = itemOf(actor, content, more);
    const { item: stored, event } = await post("/items", { actor, item });
    if (stored === null) throw new Error(`write: ${JSON.stringify(event)}`);
    return item.id;
  };
  try {
    values.item = await write(DANA, "The release freeze starts on Friday.");
    values.shared = await write(DANA, "The pager duty rotates every 90 days.", {
      grants: [{ to: "person:sam", class: "semantic", mode: "read", expires: later }],
    });
    const importer = { ...DANA, id: "import:person:dana", source: "import" as const };
    values.candidate = await write(importer, "The old wiki is read only.", {
      scope: "person:dana",
      owner: "person:dana",
      status: "candidate",
    });
    values.versioned = await write(DANA, "The retro is on Wednesdays.");
    await write(DANA, "The retro is on Thursdays.", { id: values.versioned, version: 2 });
    values.old = await write(DANA, "The stand-up is at nine.");
    values.new = await write(DANA, "The stand-up is at ten.", {
      valid_from: "2026-06-01T00:00:00.000Z",
      lineage: [values.old],
    });
    const fact = (value: string, key: string) => ({ facet: "expertise", key, value });
    await write(DANA, fact("query planning", "postgres"));
    values.guess = await write(DANA_AGENT, fact("release engineering", "releases"));
    const body = {
      body: "1. Read the file.\n2. Edit it.\n3. Read it again.",
      tools: ["read", "edit"],
    };
    values.procedure = await write(DANA_AGENT, body, {
      class: "procedural",
      status: "candidate",
      provenance: {
        kind: "model",
        ref: "agent:distilled",
        hash: strictContentHash(body as unknown as MemoryItem["content"]),
        actor: "person:dana",
      },
    });
    values.replay = {
      item_id: values.procedure,
      content_hash: strictContentHash(body as unknown as MemoryItem["content"]),
      induced_from: [],
      threshold: 2 / 3,
      outcomes: [1, 2, 3, 4, 5].flatMap((t) =>
        [1, 2, 3].map((seed) => ({ task: `t${t}`, seed, without: 0, with: 1 })),
      ),
    };
    put("replayFile", "replay.json", JSON.stringify(values.replay));
    // A decision of hers sam may read, whose answers she holds.
    const decided = { facet: "decisions", key: "versions", value: "versions go out on Tuesdays" };
    values.decision = await write(DANA, decided, {
      grants: [{ to: "person:sam", class: "semantic", mode: "read", expires: later }],
    });
    // Something sam shares with her, so that his twin has an answer for her.
    await write(SAM, "Sam runs the stand-up on Tuesdays.", {
      grants: [{ to: "person:dana", class: "semantic", mode: "read", expires: later }],
    });
    const team = { scope: "team:x" };
    values.queued = await write(SAM, "The team ships on Thursdays.", team);

    // A source two items cite, and a contradiction between them, as Plane.lint records one.
    values.source = "docs/release-policy.md";
    const cited = {
      provenance: {
        kind: "document",
        ref: values.source,
        hash: values.hash,
        actor: "person:dana",
      },
    };
    const first = await write(DANA, "The change window opens on Monday.", cited);
    const second = await write(DANA, "The change window opens on Tuesday.", {
      ...cited,
      valid_from: "2026-06-01T00:00:00.000Z",
    });
    const { db } = workspace.deps;
    values.conflict = appendEvent(db, {
      id: uuidv7(),
      ts: clock(),
      op: "lint",
      item_id: second,
      actor: "person:dana",
      scope_from: null,
      scope_to: "person:dana",
      decision: "allow",
      reason: `contradiction (warn): it contradicts ${first}, an earlier active semantic item in person:dana, as scripted/judge judged it; evidence: contradicts ${first}; model scripted/judge, seed 1; reason: scripted`,
      policy_id: "perf.world/lint/contradiction",
      schema_version: 1,
    }).id;
    const twice = "The build queue drains at noon.";
    await write(DANA, twice);
    await write(DANA, twice);
    const linted = await post("/lint", { actor: DANA, scope: "person:dana" });
    void linted;
    const { findings } = (await post("/findings", { actor: DANA })) as {
      findings: { id: string; lint_id: string }[];
    };
    values.finding = findings.find((f) => f.lint_id === "duplicate")?.id as string;

    // Reads, asks and what waits on them.
    const read = (await post("/read", { actor: DANA })) as {
      event: { id: string };
    };
    values.read = read.event.id;
    // A read of sam's through her grants, for her record of who was told.
    await post("/read", { actor: SAM, text: "pager duty" });
    const ask = async (question: string) =>
      (
        (await post("/twin/ask", { actor: SAM, person: "person:dana", question })) as {
          evidence: { read_id: string };
        }
      ).evidence.read_id;
    values.askRead = await ask("When does the pager duty rotate?");
    const marked = (await post("/twin/hold/mark", { actor: DANA, facet: "decisions" })) as {
      mark: { id: string };
    };
    values.mark = marked.mark.id;
    const reply = { answer: `Dana's twin: versions go out on Tuesdays [${values.decision}].` };
    // Two are held: the first she releases, so sam has one delivered; the other waits.
    for (const released of [true, false]) {
      await post("/twin/answer", {
        actor: DANA_AGENT,
        read_id: await ask("When do versions go out?"),
        reply,
        model: "scripted/model",
      });
      const { held } = (await post("/twin/held", { actor: DANA })) as {
        held: { item_id: string }[];
      };
      values.held = held.at(-1)?.item_id as string;
      if (released) await post("/twin/held/release", { actor: DANA, item_id: values.held });
    }
    const asked = (await post("/twin/ask-person", {
      actor: SAM,
      person: "person:dana",
      question: "Who owns the runbook?",
    })) as { ask_id: string };
    values.ask = asked.ask_id;

    // What a person sets, and what her agent did for her.
    const declared = (await post("/consent/declare", {
      actor: DANA,
      opt_out: { scope: "person:dana", topic: "salary" },
    })) as { opt_out: { id: string } };
    values.optOut = declared.opt_out.id;
    const byAgent = await agent.act("memory_consent_declare", {
      topic: "payroll",
      for_minutes: 60,
    });
    values.agentOptOut = (byAgent.structured.opt_out as { id: string }).id;
    const kept = (await post("/withhold", {
      actor: DANA,
      facet: "boundaries",
      for_seconds: 86_400,
    })) as { withhold: { id: string } };
    values.withhold = kept.withhold.id;
    const extra = (await post("/consent/declare", {
      actor: DANA,
      opt_out: { scope: "person:dana", topic: "bonus" },
    })) as { opt_out: { id: string } };
    await agent.act("memory_consent_withdraw", { id: extra.opt_out.id });
    // Her voice, from her own mails, as she states it.
    writeFileSync(at("voice-first.json"), JSON.stringify({ habits: ["Signs off with Thanks."] }));
    await cli(
      ...["twin", "voice", "write", "--file", at("voice-first.json")],
      ...[0, 1, 2, 3, 4].flatMap((i) => ["--sample", at(`mail_${i}.txt`)]),
      ...Object.entries(fill(LOGS.main, world.values)).flatMap(([k, v]) => [`--${k}`, v]),
      ...["--owner", "dana", ...DANA_MEMBER.flatMap((m) => ["--member", m])],
    );
    const voice = (await post("/twin/voice", { actor: DANA })) as { voice: { item_id: string } };
    values.voice = voice.voice.item_id;
    const { notices } = (await post("/notices", { actor: DANA })) as { notices: { id: string }[] };
    values.notice = notices.at(-1)?.id as string;
  } finally {
    await agent.close();
    close();
  }

  // What the CLI makes: a batch, plans, files of the log, and the two other logs.
  const ws = ["--db", logAt("main"), "--policy", at("policy.json")];
  const member = DANA_MEMBER.flatMap((m) => ["--member", m]);
  const mine = [...ws, "--owner", "dana", ...member];
  const staged = JSON.parse(
    await cli(
      "ingest",
      "stage",
      "sessions",
      "--allow-outside",
      ...mine,
      "--root",
      at("mem"),
      "--json",
    ),
  ) as { batch: string };
  values.batch = staged.batch;
  const planned = JSON.parse(
    await cli("review", "approve", "--batch", values.batch, ...mine, "--root", at("mem"), "--json"),
  ) as { plan: { digest: string; will: Record<string, Json>[] } };
  values.batchPlan = planned.plan.digest;
  values.batchPlanned = planned.plan.will.map(({ item_id, version, target }) => ({
    item_id: item_id as Json,
    version: version as Json,
    target: target as Json,
  }));
  const facet = JSON.parse(
    await cli(
      ...["grants", "--facet", "expertise", "--add", `person:sam,mode=read,expires=${later}`],
      ...[...mine, "--root", at("mem"), "--json"],
    ),
  ) as { plan: { digest: string; will: Record<string, Json>[] } };
  values.facetPlan = facet.plan.digest;
  values.facetPlanned = facet.plan.will.map(({ item_id, version }) => ({
    item_id: item_id as Json,
    version: version as Json,
  }));

  values.checkpoint = at("checkpoint.txt");
  await cli(
    ...["log", "checkpoint", "--db", logAt("main"), "--key", at("signing.pem")],
    ...["--out", at("checkpoint.txt")],
  );
  values.report = at("report.json");
  await cli(
    ...["audit", "export", "--from", values.past as string, "--to", later],
    ...["--key", at("signing.pem"), "--out", at("report.json"), ...ws],
  );
  // The three other logs: two to act on, and one dana was erased from.
  const other = (name: "plain" | "shred" | "erased") => [
    ...["--db", logAt(name), "--root", at(`mem-${name}`), "--owner", "dana"],
    ...["--policy", at(name === "shred" ? "shred.json" : "policy.json")],
  ];
  for (const name of ["plain", "shred", "erased"] as const)
    for (const content of ["The night shift ends at six.", "The freeze lasts two weeks."])
      await cli("write", "--content", content, ...other(name));
  // The last keeps a team's item: a receipt is checked against a store that still holds something.
  await cli(
    ...["write", "--scope", "team:x", "--content", "The team meets on Mondays."],
    ...["--member", "person:dana", "--member", "team:x", ...other("erased")],
  );
  // On the second her agent locks her voice, which she has not seen.
  const locking = served(world, clock, "shred");
  const there = await session(locking.client, clock);
  try {
    await there.act("twin_voice_lock", { locked: true });
  } finally {
    await there.close();
    locking.close();
  }
  values.bundle = at("bundle.jsonl");
  const { db, policy } = fill(LOGS.plain, world.values);
  await cli(
    "export",
    "--out",
    at("bundle.jsonl"),
    "--db",
    db,
    "--policy",
    policy,
    "--owner",
    "dana",
  );
  values.receipt = at("receipt.json");
  await cli(
    ...["erase", "--person", "person:dana", ...other("erased")],
    ...["--receipt", at("receipt.json"), "--key", at("signing.pem")],
    // Freed pages are SQLite's to give back; a Postgres log refuses the flag.
    ...(place("erased") === undefined ? ["--reclaim"] : []),
  );
  return { dir, env, values: values as Values, now: now.toISOString() };
}

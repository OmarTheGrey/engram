// What the inventory says of each route of packages/server/src/routes.ts
// (ROUTES), and of what the servers' apps answer beside the table. A body is
// what the route's own schema takes: packages/perf/test/run.test.ts sends
// each one.
import type { Input } from "../budgets.ts";
import type { Json, Log, Run, Spec, Variant } from "../entry.ts";
import type { ServerName } from "./servers.ts";

interface More {
  fresh?: true;
  before?: Spec["before"];
  log?: Log;
  refused?: true;
  note?: string;
  status?: number;
  /** The path asked, when the table's holds a parameter. */
  path?: string;
  server?: ServerName;
  variants?: Readonly<Record<string, Variant>>;
}

type Request = Extract<Run, { by: "request" }>;
const request = (
  body: Json,
  more: Pick<More, "path" | "status"> &
    Partial<Pick<Request, "headers" | "together" | "first">> = {},
): Request => ({
  by: "request",
  // The method and the path are the route table's; the inventory puts them in.
  method: "",
  path: more.path ?? "",
  ...(body === null ? {} : { body }),
  ...(more.status === undefined ? {} : { status: more.status }),
  ...(more.headers === undefined ? {} : { headers: more.headers }),
  ...(more.together === undefined ? {} : { together: more.together }),
  ...(more.first === undefined ? {} : { first: more.first }),
});
const spec =
  (cls: Spec["class"]) =>
  (inputs: readonly Input[], body: Json, more: More = {}): Spec => ({
    class: cls,
    inputs,
    run: request(body, more),
    ...(more.fresh === undefined ? {} : { fresh: more.fresh }),
    ...(more.before === undefined ? {} : { before: more.before }),
    ...(more.log === undefined ? {} : { log: more.log }),
    ...(more.server === undefined ? {} : { server: more.server }),
    ...(more.refused === undefined ? {} : { refused: more.refused }),
    ...(more.note === undefined ? {} : { note: more.note }),
    ...(more.variants === undefined ? {} : { variants: more.variants }),
  });
const served = spec("served");
const guard = spec("guard");
const whole = spec("whole");
const used = { fresh: true } as const;

const dana = "$dana";
/** An item as a client assembles it. */
export const item = (content: Json, more: Record<string, Json> = {}): Json => ({
  id: "$uuid",
  class: "semantic",
  scope: "person:dana",
  owner: "person:dana",
  content,
  provenance: { kind: "user", ref: "perf:example", hash: "$hash", actor: "person:dana" },
  confidence: 0.9,
  valid_from: "$past",
  valid_to: null,
  ttl: null,
  grants: [],
  version: 1,
  lineage: [],
  status: "active",
  store_ref: null,
  schema_version: 1,
  ...more,
});

export const QUESTION = "When does the release freeze start?";
export const ROTATES = "When does the pager duty rotate?";
export const ANSWER = "Dana's twin: the pager duty rotates every 90 days [$shared].";
/** The held answer in other words, resting on the same decision. */
export const EDITED = "Dana's twin: Tuesdays are when versions go out [$decision].";
export const TO_SAM: Json = {
  to: "person:sam",
  class: "semantic",
  mode: "read",
  expires: "$later",
};
export const VOICE: Json = { habits: ["Keeps emails short, two or three sentences."] };
/** Five mails of the person's, the fewest a voice is learned from. */
export const SAMPLES: Json = [
  "Hi Sam, thanks for the notes. I will have the numbers to you by Thursday. Thanks, Dana",
  "Hi Priya, a short one: the review moved to Monday, so please plan for that. Thanks, Dana",
  "Hi Leo, agreed. Let us keep the plan as it is and look again in January. Thanks, Dana",
  "Hi all, a quick note on the rota: I am out on Friday, so Sam has the queue. Thanks, Dana",
  "Hi Mo, good catch. I have fixed the table and left the rest as it was. Thanks, Dana",
].map((text, i) => ({ id: `s${i + 1}`, text }));
export const SUITE: Json = {
  suite: "one case",
  at: "2026-06-01T00:00:00Z",
  actors: { dana: "$dana" },
  item: { owner: "person:dana", confidence: 0.9, valid_from: "2026-01-01T00:00:00Z" },
  items: { note: { scope: "person:dana", class: "semantic", content: "a note" } },
  cases: [
    {
      name: "dana writes her own note",
      write: { as: "dana", item: "note" },
      expect: { decision: "allow" },
    },
  ],
};

const READ: readonly Input[] = [
  "items",
  "events",
  "grants",
  "scopes",
  "records",
  "text",
  "results",
];
const GUARD: readonly Input[] = ["items", "partitions", "grants", "scopes", "text", "results"];
const WRITE: readonly Input[] = ["items", "text", "rules", "marks"];
const ACT: readonly Input[] = ["items", "grants", "rules"];
const ASKED: Json = { actor: dana, question: QUESTION };
const KEYED: readonly Input[] = [...GUARD, "keys"];

export const ROUTES: Readonly<Record<string, Spec>> = {
  "POST /items": served(WRITE, { actor: dana, item: item("The build queue drains at noon.") }),
  "POST /items/check": served(WRITE, { actor: dana, item: item("The build queue drains.") }),
  "POST /read": served(
    READ,
    { actor: dana, text: "release freeze" },
    {
      note: "with a store open, so its sweep and its adoption run first",
      variants: { everything: { run: request({ actor: dana }) } },
    },
  ),
  "POST /read/{itemId}": served(
    ["items", "grants", "records"],
    { actor: dana },
    { path: "/read/$item" },
  ),
  "POST /guard": guard(GUARD, ASKED, {
    note: "on a server under the loopback waiver, so no credential is checked",
    variants: {
      deadline: { run: request({ actor: dana, question: QUESTION, deadline_ms: 50 }) },
      audience: {
        inputs: [...GUARD, "audience", "keys"],
        run: request({ actor: dana, question: ROTATES, audience: ["person:sam"] }),
        note: "what dana may read and sam may too: the item she shared",
      },
      batch: {
        server: "batch",
        run: request(ASKED, { together: 8 }),
        note: "eight at once on a server that batches guards: one commit for those that wait together",
      },
      "key-first": {
        server: "keys",
        inputs: KEYED,
        run: request(ASKED, { first: true }),
        note: "a key's first use since the server started: scrypt, once a key a process",
      },
      key: {
        server: "keys",
        inputs: KEYED,
        run: request(ASKED),
        note: "a key the server has verified already",
      },
      jwt: {
        server: "jwt",
        run: request(ASKED, { headers: { authorization: "Bearer $danaToken" } }),
        note: "a signed token of an issuer, its signature checked",
      },
      store: {
        server: "store",
        inputs: [...GUARD, "records"],
        run: request(ASKED),
        note: "the store's own search in place of the index",
      },
      noninterference: {
        server: "noninterference",
        run: request(ASKED),
        note: "the declared fields removed from the answer",
      },
      export: {
        server: "export",
        run: request(ASKED),
        note: "each decision exported to a file after the answer, on the serving thread",
      },
      candidates: {
        inputs: ["candidates", "grants", "scopes"],
        run: request({ actor: dana, question: QUESTION, candidates: ["$item", "$shared"] }),
      },
      purpose: { run: request({ actor: dana, question: QUESTION, purpose: "support" }) },
    },
  }),
  "POST /guard/stats": served([], {}),
  "POST /guard/view-as": served([...GUARD, "candidates"], {
    actor: dana,
    as: "$sam",
    question: ROTATES,
  }),
  "POST /guard/withheld": served(["events", "items"], {}),
  "POST /scopes": served(["items", "grants", "scopes", "records"], { actor: dana }),
  "POST /explain/{readId}": served(
    ["events", "results"],
    { actor: dana },
    { path: "/explain/$read" },
  ),
  "POST /explain-absent": served(["items", "grants", "text"], {
    actor: dana,
    item_id: "$item",
    text: "quarterly figures",
  }),
  "POST /promote": served(
    [...ACT, "events", "versions"],
    { actor: dana, item_id: "$candidate", to: "person:dana", review: true },
    used,
  ),
  "POST /approvals": served(["requests", "items", "events"], { actor: dana }),
  "POST /approvals/batch": served(
    ["requests", "items"],
    { actor: dana, batch: "$batch" },
    {
      variants: {
        accept: {
          fresh: true,
          run: request({
            actor: dana,
            batch: "$batch",
            act: "accept",
            planned: "$batchPlanned",
          }),
        },
      },
    },
  ),
  "POST /approvals/approve": served(
    [...ACT, "requests"],
    { actor: dana, item_id: "$queued", to: "team:x" },
    used,
  ),
  "POST /approvals/refuse": served(
    [...ACT, "requests"],
    { actor: dana, item_id: "$queued", reason: "unclear" },
    used,
  ),
  "POST /approvals/answer": served(
    ["requests", "items"],
    { actor: dana, ask_id: "$ask", note: "The platform team." },
    used,
  ),
  "POST /procedures": served(["items", "events"], { actor: dana }),
  "POST /procedures/check": served(["items", "text"], {
    actor: dana,
    item_id: "$procedure",
    replay: "$replay",
  }),
  "POST /procedures/admit": served(
    ["items", "text"],
    { actor: dana, item_id: "$procedure", to: "person:dana", replay: "$replay" },
    {
      ...used,
    },
  ),
  "POST /grants": served(ACT, { actor: dana, item_id: "$item", add: [TO_SAM] }, used),
  "POST /consent": served(["marks"], { actor: dana }),
  "POST /consent/declare": served(
    ["marks"],
    { actor: dana, opt_out: { scope: "person:dana", topic: "holiday" } },
    used,
  ),
  "POST /consent/withdraw": served(["marks"], { actor: dana, id: "$optOut" }, used),
  "POST /consent/seen": served(["marks"], { actor: dana, id: "$agentOptOut" }, used),
  "POST /withhold": served(
    ["marks", "items"],
    { actor: dana, facet: "tone", for_seconds: 3600 },
    used,
  ),
  "POST /withhold/release": served(["marks"], { actor: dana, id: "$withhold" }, used),
  "POST /pause": served(["marks"], { actor: dana, for_seconds: 3600 }, used),
  "POST /resume": served(
    ["marks"],
    { actor: dana },
    { ...used, before: [["pause", "--for", "1d"]] },
  ),
  "POST /withholds": served(["marks"], { actor: dana }),
  "POST /who-can-read/item": served(["grants", "rules"], { actor: dana, item_id: "$shared" }),
  "POST /who-can-read/scope": served(["rules"], { actor: dana, scope: "team:x" }),
  "POST /retain": served(["items", "events", "rules"], { actor: dana, scope: "person:dana" }),
  "POST /events": served(
    ["events", "scopes", "results"],
    { actor: dana },
    {
      note: "every event the actor may see, which no surface of Engram's own asks for any more",
      variants: {
        page: { run: request({ actor: dana, limit: 200, order: "newest" }) },
        counts: {
          run: request({ actor: dana, limit: 1, counts: true }),
          note: "what the console's first page and its charts are drawn from",
        },
      },
    },
  ),
  "POST /events/attestations": served(["events", "scopes", "results"], { actor: dana }),
  "POST /diff": served(["events", "items", "results"], { actor: dana, scope: "person:dana" }),
  "POST /export": whole(["items", "events", "bytes"], { actor: dana }),
  "POST /export/subject": whole(["items", "events", "bytes"], {
    actor: dana,
    subject: "person:dana",
  }),
  "POST /erase": whole(
    ["items", "events", "bytes"],
    { actor: dana, person: "person:dana" },
    { ...used, log: "plain" },
  ),
  "POST /audit/export": whole(
    ["events"],
    { actor: dana, from: "$past", to: "$later" },
    {
      variants: {
        // Card GV59d4: what the console asks, again and again until the statement comes.
        step: {
          run: request({ actor: dana, from: "$past", to: "$later", within_ms: 100 }),
          class: "served",
          note: "the first step of a check: how far it is, or the statement where that is all of it",
        },
      },
    },
  ),
  "GET /policy": served(["rules"], null),
  "POST /policy/test": served(["cases", "rules"], { suite: SUITE }),
  "POST /policy/diff": served(["rules"], { candidate: "$strict" }),
  "POST /policy/history": served(["events"], { actor: dana }),
  "POST /lint": whole(["items", "rules", "findings"], { actor: dana, scope: "person:dana" }),
  "POST /findings": served(["findings", "events"], { actor: dana }),
  "POST /findings/resolve": served(
    ["findings", "items"],
    { actor: dana, finding_id: "$finding", action: { kind: "retire" } },
    used,
  ),
  "POST /knowledge/sources": served(["items", "results"], { actor: dana }),
  "POST /knowledge/lineage": served(["items", "events", "versions"], {
    actor: dana,
    ref: "$source",
  }),
  "POST /knowledge/conflicts": served(["findings", "events", "items"], { actor: dana }),
  "POST /knowledge/conflicts/resolve": served(
    ["findings", "items"],
    { actor: dana, finding_id: "$conflict", resolution: { kind: "supersede" } },
    used,
  ),
  "POST /simulate": whole(["steps", "rules"], { workload: "$workloadBody", policy: "$strict" }),
  "POST /distill": served(
    [],
    { sessions: [], method: { id: "awm", model: "scripted/model", seed: 1 } },
    { status: 501, note: "not built (docs/tasks/backlog.md): the refusal is what it answers" },
  ),
  "POST /supersede": served(["items", "versions"], { actor: dana, item_id: "$new" }),
  "POST /twin/profile": served(["items", "facts", "events"], {
    actor: dana,
    person: "person:dana",
  }),
  "POST /twin/ask": served(["items", "facts", "grants", "text"], {
    actor: "$sam",
    person: "person:dana",
    question: ROTATES,
  }),
  "POST /twin/answer/evidence": served(["events", "items", "text"], {
    actor: dana,
    read_id: "$askRead",
    question: ROTATES,
  }),
  "POST /twin/answer": served(
    ["events", "items", "text"],
    {
      actor: "$danaAgent",
      read_id: "$askRead",
      reply: { answer: ANSWER },
      model: "scripted/model",
    },
    used,
  ),
  "POST /twin/hold/marks": served(["marks"], { actor: dana }),
  "POST /twin/hold/mark": served(["marks"], { actor: dana, facet: "expertise" }, used),
  "POST /twin/hold/unmark": served(["marks"], { actor: dana, mark_id: "$mark" }, used),
  "POST /twin/held": served(["requests", "events"], { actor: dana }),
  "POST /twin/held/release": served(["requests"], { actor: dana, item_id: "$held" }, used),
  "POST /twin/held/edit": served(
    ["requests", "text"],
    { actor: dana, item_id: "$held", reply: { answer: EDITED } },
    used,
  ),
  "POST /twin/delivered": served(["events"], { actor: "$sam" }),
  "POST /twin/disclosures": served(["events", "grants", "items"], { actor: dana }),
  "POST /twin/ask-person": served(
    ["requests"],
    { actor: dana, person: "person:sam", question: "Who runs the stand-up?" },
    {
      ...used,
    },
  ),
  "POST /twin/asks": served(["requests", "events"], { actor: "$sam" }),
  "POST /twin/interview": served(["facts"], { actor: dana }),
  "POST /twin/interview/answer": served(
    ["facts", "items"],
    { actor: dana, question: "skills", answer: ["caching"] },
    used,
  ),
  "POST /twin/facts": served(
    ["facts", "items"],
    { actor: dana, fact: { facet: "expertise", key: "caching", value: "invalidation" } },
    used,
  ),
  "POST /twin/grants": served(
    ["facts", "items", "grants"],
    { actor: dana, facet: "expertise", add: [TO_SAM] },
    {
      variants: {
        act: {
          fresh: true,
          run: request({
            actor: dana,
            facet: "expertise",
            add: [TO_SAM],
            planned: "$facetPlanned",
          }),
        },
      },
    },
  ),
  "POST /twin/confirm": served(["facts", "items"], { actor: dana, item_id: "$guess" }, used),
  "POST /twin/confirm/check": served(["facts", "items"], { actor: dana, item_id: "$guess" }),
  "POST /twin/voice": served(["items"], { actor: dana }),
  "POST /twin/voice/write": served(["items", "text"], { actor: dana, voice: VOICE }, used),
  "POST /twin/voice/lock": served([], { actor: dana, locked: true }, used),
  "POST /twin/voice/seen": served([], { actor: dana }, { ...used, log: "shred" }),
  "POST /twin/voice/prompt": served(["items", "text"], {
    actor: dana,
    intent: "say the numbers come on Thursday",
  }),
  "POST /twin/voice/label": served(["items", "text"], {
    actor: dana,
    draft: "Hi Sam, the numbers come on Thursday.",
    audience: "person:sam",
    model: "scripted/model",
  }),
  "POST /twin/voice/label-hidden": served(
    ["items", "text"],
    {
      actor: dana,
      draft: "A note to myself about Thursday.",
      audience: "person:dana",
      model: "scripted/model",
      hide_label: true,
    },
    used,
  ),
  "POST /acts/plan": served(["marks", "requests"], {
    actor: dana,
    act: "consent-withdraw",
    id: "$optOut",
  }),
  "POST /notices": served(["requests", "events"], { actor: dana }),
  "POST /notices/seen": served(["requests"], { actor: dana, id: "$notice" }, used),
  "POST /items/import": served(WRITE, {
    actor: dana,
    item: item("The old wiki moved to the new one."),
  }),
  "POST /keys/record": served(
    ["keys"],
    {
      actor: dana,
      key: { id: "$keyId", actor: "person:dana", source: "user", expires: "$later" },
    },
    { ...used, server: "keys", note: "looked up in the server's own key file" },
  ),
  "POST /bypass": served(
    [],
    { actor: "$danaAgent", bypass: { command: "mem0 add 'a fact'", store: "mem0" } },
    { refused: true, note: "the record of a block is itself a deny" },
  ),
  "GET /viewer": served([], null),
  "GET /health": served([], null),
};

const get = (path: string, status?: number): Spec["run"] => ({
  by: "request",
  method: "GET",
  path,
  ...(status === undefined ? {} : { status }),
});
/** A chat completion through the gateway, as a client of a model's own API sends it. */
const chat = (stream: boolean, headers?: Record<string, string>): Spec["run"] => ({
  by: "request",
  method: "POST",
  path: "/v1/chat/completions",
  ...(headers === undefined ? {} : { headers }),
  body: {
    model: "local-model",
    ...(stream ? { stream } : {}),
    messages: [{ role: "user", content: QUESTION }],
  },
});
const EVERY = "it runs in every request of the app, so it is in the time of each";

/**
 * What the three apps answer beside the route table, by how the source
 * registers it (./scan.ts registrations). A string is why it has no entry.
 */
export const APPS: Readonly<Record<string, Spec | string>> = {
  "serve use GUARD_PATH": EVERY,
  'serve use "*" loopbackGuard': EVERY,
  'serve use "*" bodyLimit': EVERY,
  'serve use "*" credentialGuard': `${EVERY} on a server with credentials: http/POST /guard#key and #jwt`,
  'gateway use "*" loopbackGuard': EVERY,
  'gateway use "*" credentialGuard': EVERY,
  'mcp use "*" loopbackGuard': EVERY,
  'mcp use "*" bodyLimit': EVERY,
  "mcp use MCP_PATH credentialGuard": EVERY,
  "serve get path": {
    class: "served",
    inputs: [],
    server: "keys",
    run: get("/.well-known/oauth-protected-resource"),
    note: "the resource metadata, served with credentials",
  },
  'serve on ["GET", "HEAD"] "*"': {
    class: "served",
    inputs: ["bytes"],
    server: "waiver",
    run: get("/"),
    note: "the console's files, once make ui built them; how long the page takes is the console surface's",
  },
  "serve notFound": {
    class: "served",
    inputs: [],
    server: "waiver",
    run: get("/api/v1/nothing", 404),
  },
  "serve on r.method.toUpperCase honoPath": "it is the route table, whose every route has an entry",
  "gateway get HEALTH_PATH": {
    class: "served",
    inputs: [],
    server: "gateway",
    run: get("/health"),
  },
  "gateway post CHAT_PATH": {
    class: "gateway",
    inputs: GUARD,
    server: "gateway",
    run: chat(true),
    note: "to the first token, against the same upstream asked directly, as make gateway-ttft pairs them",
    variants: {
      whole: { run: chat(false), note: "not streamed: to the whole reply" },
      strict: {
        run: chat(true, { "x-engram-mode": "strict" }),
        note: "strict mode holds each sentence until its citation is checked, so its first token is later",
      },
    },
  },
  "gateway notFound": {
    class: "served",
    inputs: [],
    server: "gateway",
    run: get("/nothing", 404),
  },
  "mcp all MCP_PATH": {
    class: "served",
    inputs: ["tools"],
    server: "mcp",
    run: {
      by: "request",
      method: "POST",
      path: "/mcp",
      headers: { accept: "application/json, text/event-stream" },
      body: {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "engram-perf", version: "0" },
        },
      },
    },
    note: "a new session over streamable HTTP; a few tools' time over it is the mcp surface's http entries",
  },
};

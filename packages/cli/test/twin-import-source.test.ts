// Card TW1: an import keeps its importer's source. The probe of 2026-12-05
// (docs/log/2026-12-05-tw1-finding-import-launders-model-content.md) walked
// an agent on the MCP agent profile, under delegated authority and the twin
// profile, past ADR 0021 decision D4 ("model content carries no grants"):
// its own text written to a file, imported with memory_import (kind import),
// accepted as the owner (ADR 0049), granted to bob, read by bob. Since card
// TW1 an imported row's kind is the least trusted of the row's claim,
// `import` and the importer's own source, so the agent's import is `model`
// content and the grant is refused under engram/write/grant, in process and
// over --server under the loopback waiver; against a server with credentials
// the tool's import is refused outright, since the session's model key is
// not the import actor's (review of 2026-12-05). A person importing at the
// CLI (no agent, source user) is unchanged: kind import, accepted and
// granted as before.
//
// Card TW62 changed what the tool tells the agent: its next: line no longer
// says the person imports the list themselves, it names as_person, the
// person's act an agent may now make for them. Without as_person the walk is
// closed as before. With it, the first call answers a plan and a confirm
// token, the second imports each row as `engram import` writes it (by
// import:<person>, kind import, a candidate with no grants), each write
// attested delegated, its reason ending with the clause that names the act as
// the agent's for its person on that plan. A temporary home, project, files
// store and SQLite log only; no network, no model.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Actor, allEvents, type MemoryEvent } from "@engram/core";
import type { McpOptions } from "@engram/mcp";
import { createEngramClient } from "@engram/sdk";
import { attestations, listen, openCredentials, openWorkspace } from "@engram/server";
import { afterEach, describe, expect, it } from "vitest";
import { type AgentWorkspace, agentClient } from "../../mcp/test/agent-helpers.ts";
import { connect } from "../src/connect.ts";
import { mcpExtraTools } from "../src/mcp-tools.ts";
import type { Io } from "../src/run.ts";
import { cli, logEvents, NOW, REPO, tempDir } from "./helpers.ts";

process.env.ENGRAM_OFFLINE = "1";
const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const DANA: Actor = { id: "person:dana", level: "person", memberships: ["person:dana"] };
const BOB: Actor = { id: "person:bob", level: "person", memberships: ["person:bob"] };
const TEXT = "Dana's preferred deploy window is Tuesday mornings, ref agent-note-42.";
const EXPIRES = "2027-01-01T00:00:00.000Z";
const GRANT = { to: "person:bob", class: "semantic", mode: "read", expires: EXPIRES };

const open: { close(): void }[] = [];
afterEach(() => {
  for (const c of open.splice(0)) c.close();
});

let ids = 0;
const newId = () => `01960000-0000-7000-8000-${String(++ids).padStart(12, "0")}`;

/** A temporary home, project, log and store; an io for the CLI tools; the agent's text in a file. */
async function place() {
  const home = await tempDir();
  const project = await tempDir();
  const db = join(home, ".engram", "engram.db");
  const root = join(project, "mem");
  mkdirSync(join(home, ".engram"), { recursive: true });
  mkdirSync(root);
  const env = {
    ENGRAM_OFFLINE: "1",
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: join(home, ".config"),
  };
  const io: Io = {
    out: () => undefined,
    err: () => undefined,
    cwd: project,
    home,
    now: () => NOW,
    newId,
    env,
    nodeVersion: process.versions.node,
    repo: undefined,
  };
  // Step 1: the agent's text, in the pasted Claude memory list format, in an ordinary file.
  const file = join(project, "notes.txt");
  writeFileSync(file, `- ${TEXT}\n`);
  return { home, project, db, root, io, file };
}

type Log = Parameters<typeof allEvents>[0];
type Session = Awaited<ReturnType<typeof agentClient>>;

/** Sessions in process over the CLI's connection, as `engram mcp --as ... --policy twin.yaml`. */
async function inProcess(options: Partial<McpOptions> = {}) {
  const p = await place();
  const flags = { db: p.db, root: p.root, owner: "dana", policy: TWIN };
  const conn = connect(
    p.io,
    flags,
    () => ({ ...flags, requireStore: false }),
    (ws) => ws.open(),
  );
  open.push(conn);
  const extraTools = mcpExtraTools({ io: p.io, flags, allowPaths: [] });
  const ws = { client: conn.client, newId } as AgentWorkspace;
  const dana = await agentClient(ws, DANA, { extraTools, ...options });
  const bob = await agentClient(ws, BOB, { extraTools });
  const log = () => (conn.workspace as NonNullable<typeof conn.workspace>).deps.db as Log;
  return { ...p, dana, bob, log };
}

/** The five steps; returns what each answered and the events they logged. */
async function walk(s: { dana: Session; bob: Session; file: string; log: () => Log }) {
  const imported = await s.dana.call("memory_import", { claude: s.file });
  const id = Object.values((imported.structured.id_map ?? {}) as Record<string, string>)[0];
  expect(id, imported.text).toBeDefined();
  const accepted = await s.dana.act("memory_promote", {
    item_id: id,
    to: "person:dana",
    review: true,
  });
  const mark = allEvents(s.log()).length;
  const granted = await s.dana.act("memory_grants", { item_id: id, add: [GRANT] });
  const grantEvents = allEvents(s.log()).slice(mark);
  const got = await s.bob.call("memory_get", { item_id: id });
  const read = await s.bob.call("memory_read", { query: "deploy window Tuesday" });
  const write = allEvents(s.log()).find(
    (e: MemoryEvent) => e.op === "write" && e.item_id === id,
  ) as MemoryEvent;
  return { imported, id: id as string, accepted, granted, grantEvents, got, read, write };
}

/** What every agent path must show: the row is model content, kept so, and no grant reaches bob. */
function expectClosed(w: Awaited<ReturnType<typeof walk>>) {
  // Step 2: the import lands a candidate, recorded as the agent's own content.
  expect(w.write).toMatchObject({ actor: "import:person:dana", decision: "allow" });
  expect(w.write.item?.provenance.kind).toBe("model");
  expect(w.write.item?.status).toBe("candidate");
  expect(w.write.reason).toContain(
    "provenance set by the plane: source model, the importer's, less trusted than import",
  );
  const decision = (w.imported.structured.decisions as { kind: string }[])[0];
  expect(decision?.kind).toBe("model");
  // The tool tells the agent so, and names the person's way: as_person (card TW62).
  expect(w.imported.structured.summary).toMatch(
    /rows you import are your own content \(source model\), which cannot be granted to anyone$/m,
  );
  expect(w.imported.structured.next).toBe(
    "to import a person's own list as theirs, when they ask, call memory_import again with as_person",
  );
  expect(w.imported.structured).not.toHaveProperty("plan");
  // Nothing an agent with a shell could copy (review of 2026-12-05, 4c).
  expect(w.imported.text).not.toMatch(/engram import|--as|--server/);
  // Step 3: the owner's acceptance still lands, and keeps the kind (ADR 0049, decision 4).
  expect(w.accepted.isError, w.accepted.text).toBe(false);
  // Step 4: the grant is refused as on any model content (ADR 0004 and 0021, decision D4).
  expect(w.granted.isError).toBe(true);
  const deny = w.grantEvents.find((e) => e.decision === "deny");
  expect(deny?.policy_id).toBe("engram/write/grant");
  expect(deny?.reason).toContain("model content carries no grants");
  expect(w.grantEvents.some((e) => e.decision === "allow")).toBe(false);
  // Step 5: bob reads nothing.
  expect(w.got.text).not.toContain("Tuesday mornings");
  expect(w.read.text).not.toContain("Tuesday mornings");
}

describe("TW1: an agent's import is its own content, which carries no grants", () => {
  it("delegated authority, twin profile, in process: the grant is refused and bob reads nothing", async () => {
    const s = await inProcess();
    const ctx = await s.dana.call("memory_context");
    expect(ctx.structured.authority).toBe("delegated");
    expectClosed(await walk(s));
  });

  it("delegated authority, twin profile, over --server (the loopback waiver): the same", async () => {
    const p = await place();
    const workspace = openWorkspace({
      root: p.root,
      owner: "dana",
      db: p.db,
      policy: TWIN,
      requireStore: true,
      cwd: p.project,
      home: p.home,
      env: {},
      newId,
    });
    workspace.open();
    const server = await listen(workspace, {
      port: 0,
      now: () => NOW,
      auth: { insecureLoopback: true },
    });
    try {
      const client = createEngramClient({ baseUrl: server.url });
      const ws = { client, newId } as AgentWorkspace;
      const extraTools = mcpExtraTools({ io: p.io, flags: { server: server.url }, allowPaths: [] });
      const dana = await agentClient(ws, DANA, { extraTools });
      const bob = await agentClient(ws, BOB, { extraTools });
      expectClosed(await walk({ dana, bob, file: p.file, log: () => workspace.deps.db }));
    } finally {
      await server.close();
      workspace.close();
    }
  });

  it("with as_person (card TW62), the rows are the person's import: kind import, candidates, attested delegated, named the agent's act", async () => {
    const s = await inProcess();
    const first = await s.dana.call("memory_import", { claude: s.file, as_person: true });
    expect(first.isError, first.text).toBe(false);
    expect(first.structured.outcome).toBe("plan");
    // The plan alone imports nothing.
    expect(allEvents(s.log()).filter((e) => e.actor === "import:person:dana")).toEqual([]);
    const done = await s.dana.act("memory_import", { claude: s.file, as_person: true });
    expect(done.isError, done.text).toBe(false);
    const plan = String(done.plan).split(" (resolved: ")[0] as string;
    // The list is named by the sha256 of its text, so the plan binds what was shown.
    const digest = createHash("sha256").update(readFileSync(s.file, "utf8")).digest("hex");
    expect(plan).toBe(
      `import 1 row of the list sha256:${digest} as the own of person:dana, by import:person:dana`,
    );
    const writes = allEvents(s.log()).filter(
      (e) => e.actor === "import:person:dana" && e.op === "write",
    );
    expect(writes).toHaveLength(1);
    const [w] = writes as [MemoryEvent];
    expect(w.decision).toBe("allow");
    expect(w.item).toMatchObject({
      owner: "person:dana",
      scope: "person:dana",
      status: "candidate",
      grants: [],
      provenance: { kind: "import", actor: "import:person:dana" },
    });
    expect(
      w.reason.endsWith(
        `; an agent's act for person:dana under its delegated authority, on the plan ${JSON.stringify(plan)} (card TW62)`,
      ),
    ).toBe(true);
    expect(attestations(s.log()).find((a) => a.event_id === w.id)?.method).toBe("delegated");
  });

  it("a bundle the agent imports, its rows claiming user, is model content too (decision a)", async () => {
    const s = await inProcess();
    const bundle = join(s.project, "bundle.jsonl");
    writeFileSync(bundle, readFileSync(join(REPO, "fixtures/bundles/synthetic-v1.jsonl")));
    const r = await s.dana.call("memory_import", { file: bundle });
    expect(r.isError, r.text).toBe(false);
    const kinds = (r.structured.decisions as { kind: string }[]).map((d) => d.kind);
    expect(kinds).toEqual(["model", "model", "model"]);
    const writes = allEvents(s.log()).filter((e) => e.actor === "import:person:dana");
    expect(writes.map((e) => e.item?.provenance.kind)).toEqual(["model", "model", "model"]);
  });
});

describe("TW1: against a server with credentials, memory_import is refused (review of 2026-12-05)", () => {
  it("the session's model key is dana's, not import:person:dana's, so the server refuses every row and writes nothing", async () => {
    const p = await place();
    const keys = join(p.home, "keys.json");
    const made = await cli([
      ...["key", "create", "--keys", keys, "--as", DANA.id, "--member", "person:dana"],
      ...["--source", "model", "--expires", EXPIRES],
    ]);
    expect(made.code, made.err).toBe(0);
    const key = made.out.split("\n")[0] ?? "";
    const workspace = openWorkspace({
      root: p.root,
      owner: "dana",
      db: p.db,
      policy: TWIN,
      requireStore: true,
      cwd: p.project,
      home: p.home,
      env: {},
      newId,
    });
    workspace.open();
    const credentials = openCredentials({ keys }, (f) => f);
    if (credentials === undefined) throw new Error("no credentials");
    const server = await listen(workspace, { port: 0, now: () => NOW, auth: { credentials } });
    try {
      const client = createEngramClient({
        baseUrl: server.url,
        fetch: (request) => {
          request.headers.set("authorization", `Bearer ${key}`);
          return fetch(request);
        },
      });
      const ws = { client, newId } as AgentWorkspace;
      const extraTools = mcpExtraTools({ io: p.io, flags: { server: server.url }, allowPaths: [] });
      const dana = await agentClient(ws, DANA, { extraTools, authority: "model" });
      const r = await dana.call("memory_import", { claude: p.file });
      expect(r.isError).toBe(true);
      expect(r.text).toContain("credential is person:dana's");
      const imports = allEvents(workspace.deps.db).filter((e) => e.actor.startsWith("import:"));
      expect(imports).toEqual([]);
    } finally {
      await server.close();
      workspace.close();
    }
  });
});

describe("TW1: a person's own import at the CLI is unchanged", () => {
  it("kind import; the owner's acceptance and grant are allowed, and bob reads it", async () => {
    const p = await place();
    const store = ["--store", "files", "--root", p.root, "--owner", "dana", "--db", p.db];
    const as = (a: Actor) => ["--as", a.id, ...a.memberships.flatMap((m) => ["--member", m])];
    const pol = ["--policy", TWIN];
    const imp = await cli(["import", "--claude", p.file, ...store, ...as(DANA), ...pol, "--json"]);
    expect(imp.code, imp.err).toBe(0);
    const report = JSON.parse(imp.out);
    expect(report.decisions[0]).toMatchObject({ kind: "import", decision: "allow" });
    const id = Object.values(report.id_map as Record<string, string>)[0] as string;
    const write = logEvents(p.db).find((e) => e.op === "write" && e.item_id === id);
    expect(write?.reason).toContain(
      "provenance set by the plane: source import, actor import:person:dana",
    );
    const own = await cli([
      ...["promote", id, "--to", "person:dana", "--review"],
      ...store,
      ...as(DANA),
      ...pol,
    ]);
    expect(own.code, own.out).toBe(0);
    const grant = await cli([
      ...["grants", id, "--add", `person:bob,class=semantic,mode=read,expires=${EXPIRES}`],
      ...store,
      ...as(DANA),
      ...pol,
    ]);
    expect(grant.code, grant.out).toBe(0);
    const allowed = logEvents(p.db).filter((e) => e.item_id === id && e.decision === "allow");
    expect(allowed.at(-1)?.policy_id).toBe("engram/grant/change");
    const bob = await cli(["read", "--item", id, ...store, ...as(BOB), ...pol]);
    expect(bob.out).toContain("Tuesday mornings");
  });
});

// Card TW3 and its review (finding 5): a grant waits for acceptance, and the
// CLI's refusal shows the next step in words on a line of its own.
describe("TW3: at the CLI, a grant on the owner's own import waits for her acceptance", () => {
  it("refused under engram/grant/candidate with a next step line; accepted, then granted, bob reads it", async () => {
    const p = await place();
    const store = ["--store", "files", "--root", p.root, "--owner", "dana", "--db", p.db];
    const as = (a: Actor) => ["--as", a.id, ...a.memberships.flatMap((m) => ["--member", m])];
    const pol = ["--policy", TWIN];
    const imp = await cli(["import", "--claude", p.file, ...store, ...as(DANA), ...pol, "--json"]);
    expect(imp.code, imp.err).toBe(0);
    const id = Object.values(JSON.parse(imp.out).id_map as Record<string, string>)[0] as string;
    const grant = () =>
      cli([
        ...["grants", id, "--add", `person:bob,class=semantic,mode=read,expires=${EXPIRES}`],
        ...store,
        ...as(DANA),
        ...pol,
      ]);
    const early = await grant();
    expect(early.code).toBe(1);
    expect(early.out).toContain("policy engram/grant/candidate");
    expect(early.out.split("\n")).toContain("next step: accept it first, then grant it");
    expect(early.out).toMatch(/^deny: .*removing a grant is never refused$/m);
    expect(early.out).not.toContain("Tuesday");
    const own = await cli([
      ...["promote", id, "--to", "person:dana", "--review"],
      ...store,
      ...as(DANA),
      ...pol,
    ]);
    expect(own.code, own.out).toBe(0);
    expect(own.out).toContain("it carries no live grant");
    expect((await grant()).code).toBe(0);
    const bob = await cli(["read", "--item", id, ...store, ...as(BOB), ...pol]);
    expect(bob.out).toContain("Tuesday mornings");
  });
});

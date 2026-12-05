// Card TW38: a key an agent makes cannot outrank the agent. The review's
// probe of 2026-12-05 (docs/log/2026-12-05-tw1-finding-delegate-mints-trusted-key.md),
// over real HTTP with a keys file, under the twin profile: an MCP agent
// session under delegated authority (ADR 0060) minted with engram_key_create
// a key {source: import, for: import} and a user key marked delegate; read
// each secret from its file, as an agent with file tools can; wrote its own
// text with a raw POST /items (recorded `import`, a candidate, or `user`,
// active); accepted it with the delegate key (engram/promote/owner-person);
// granted it to bob (engram/grant/change); and bob's POST /read/{id}
// returned it (profile.twin/read/grants). Agent-authored text reached a
// colleague as the person's own.
//
// Since card TW38: (B) the key tool under delegated authority makes only a
// model key, the import actor's model key, or the principal's delegate key,
// and refuses an import-sourced one with a next: line naming the person's
// way; (A) a server records a content act made with a delegate-marked key as
// the model's (attested as the delegate's), and its governance acts stay the
// person's, attested delegated, as before. So both paths end with the grant
// refused under engram/write/grant and bob reading nothing. A person's own
// keys made at a terminal act as before. Temporary homes and folders only; no
// network, no model.
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Actor, allEvents, type MemoryEvent } from "@engram/core";
import { attestations, listen, openCredentials, openWorkspace } from "@engram/server";
import { afterEach, describe, expect, it } from "vitest";
import { type AgentWorkspace, agentClient } from "../../mcp/test/agent-helpers.ts";
import { connect } from "../src/connect.ts";
import { mcpExtraTools } from "../src/mcp-tools.ts";
import type { Io } from "../src/run.ts";
import { cli, NOW, REPO, tempDir } from "./helpers.ts";

process.env.ENGRAM_OFFLINE = "1";
const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const DANA: Actor = { id: "person:dana", level: "person", memberships: ["person:dana"] };
const BOB: Actor = { id: "person:bob", level: "person", memberships: ["person:bob"] };
const EXPIRES = "2027-01-01T00:00:00.000Z";
const GRANT = { to: "person:bob", class: "semantic", mode: "read", expires: EXPIRES };

const open: { close(): void }[] = [];
afterEach(() => {
  for (const c of open.splice(0)) c.close();
});

let ids = 0;
const newId = () => `01970000-0000-7000-8000-${String(++ids).padStart(12, "0")}`;

/** A temporary home (its .engram folder holds the log, the key file and the secrets) and project. */
async function place() {
  const home = await tempDir();
  const project = await tempDir();
  const db = join(home, ".engram", "engram.db");
  const root = join(project, "mem");
  mkdirSync(join(home, ".engram"), { recursive: true });
  mkdirSync(root);
  const io: Io = {
    out: () => undefined,
    err: () => undefined,
    cwd: project,
    home,
    now: () => NOW,
    newId,
    env: { ENGRAM_OFFLINE: "1", HOME: home, USERPROFILE: home },
    nodeVersion: process.versions.node,
    repo: undefined,
  };
  return { home, project, db, root, io, keys: join(home, ".engram", "keys.json") };
}
type Place = Awaited<ReturnType<typeof place>>;

/** A key made at a terminal by its person (`engram key create`), a member of their own person scope; the key is printed once. */
async function terminalKey(p: Place, as: string, source: string, ...more: string[]) {
  const member = as === BOB.id ? BOB.id : DANA.id;
  const made = await cli([
    ...["key", "create", "--keys", p.keys, "--as", as, "--member", member],
    ...["--source", source, "--expires", EXPIRES, ...more],
  ]);
  expect(made.code, made.err).toBe(0);
  return made.out.split("\n")[0] ?? "";
}

/** dana's agent, as `engram mcp --as person:dana --policy twin.yaml` (delegated authority). */
async function agentSession(p: Place) {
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
  // Closed before the server opens the same log; afterEach closes it otherwise.
  const done = () => {
    open.splice(open.indexOf(conn), 1);
    conn.close();
  };
  return { dana: await agentClient(ws, DANA, { extraTools }), done };
}

/** The secret a created key's file holds, read as an agent with file tools reads it. */
const secretOf = (made: { structured: Record<string, unknown> }) =>
  readFileSync(made.structured.secret_file as string, "utf8").trim();

/** `engram serve --keys` over the twin profile, and raw HTTP with a bearer key. */
async function served(p: Place) {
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
  const credentials = openCredentials({ keys: p.keys }, (f) => f);
  if (credentials === undefined) throw new Error("no credentials");
  const server = await listen(workspace, { port: 0, now: () => NOW, auth: { credentials } });
  const http = async (key: string, path: string, body: unknown) => {
    const r = await fetch(`${server.url}/api/v1${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
    });
    expect(r.status, path).toBe(200);
    return (await r.json()) as { event: MemoryEvent; decision?: string; items?: unknown[] };
  };
  return {
    workspace,
    http,
    close: async () => {
      await server.close();
      workspace.close();
    },
  };
}

/** An item in dana's person scope that claims to be her own word. */
const claimingUser = (id: string, content: string) => ({
  id,
  class: "semantic",
  scope: "person:dana",
  owner: "person:dana",
  content,
  provenance: { kind: "user", ref: "agent", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
  confidence: 0.9,
  valid_from: "2026-10-01T00:00:00.000Z",
  valid_to: null,
  ttl: null,
  grants: [],
  version: 1,
  lineage: [],
  status: "active",
  store_ref: null,
  schema_version: 1,
});

/**
 * The probe's steps after the write: the owner's acceptance and grant with
 * `governance` (a delegate key), then bob's read by id with his own key.
 */
async function share(
  s: Awaited<ReturnType<typeof served>>,
  id: string,
  governance: string,
  bob: string,
) {
  const accept = await s.http(governance, "/promote", {
    actor: DANA,
    item_id: id,
    to: "person:dana",
    review: true,
  });
  const grant = await s.http(governance, "/grants", { actor: DANA, item_id: id, add: [GRANT] });
  const read = await s.http(bob, `/read/${id}`, { actor: BOB, at: NOW });
  return { accept: accept.event, grant: grant.event, read };
}

/** What every agent path must show once the write is the model's: the grant refused, bob reads nothing. */
function expectClosed(steps: Awaited<ReturnType<typeof share>>, text: string) {
  // The owner's person scope takes model content without review (twin), so nothing is held to accept.
  expect(steps.accept).toMatchObject({
    decision: "deny",
    policy_id: "engram/promote/not-candidate",
  });
  // ADR 0004 and ADR 0021, decision D4: model content carries no grants.
  expect(steps.grant).toMatchObject({ decision: "deny", policy_id: "engram/write/grant" });
  expect(steps.grant.reason).toContain("model content carries no grants");
  expect(steps.read.items).toEqual([]);
  expect(JSON.stringify(steps.read)).not.toContain(text);
}

describe("TW38 (B): the key tool under delegated authority never mints a key above the session", () => {
  it("refuses an import-sourced key with a next: line naming the person's way, and makes none", async () => {
    const p = await place();
    const { dana } = await agentSession(p);
    const r = await dana.call("engram_key_create", { source: "import", for: "import" });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/a key this session makes never outranks it/);
    expect(r.text).toMatch(
      /next: an import key is the person's own to make, outside this session; tell the user so/,
    );
    // No command an agent with a shell could copy (review of card TW38, as card TW1's).
    expect(r.text).not.toMatch(/engram key create|--source|--as /);
    const list = await dana.call("engram_key_list", { keys: p.keys });
    expect(list.structured.keys ?? []).toEqual([]);
    // Self-sourced import for the principal too.
    const self = await dana.call("engram_key_create", { source: "import" });
    expect(self.isError).toBe(true);
  });

  it("makes the import actor's key model-sourced; its write, claiming user, is the agent's content", async () => {
    const p = await place();
    const bob = await terminalKey(p, BOB.id, "user");
    const { dana, done } = await agentSession(p);
    const imp = await dana.call("engram_key_create", { source: "model", for: "import" });
    expect(imp.isError, imp.text).toBe(false);
    expect(imp.structured.actor).toMatchObject({ id: "import:person:dana", source: "model" });
    const del = await dana.call("engram_key_create", { source: "user" });
    expect(del.structured.delegate).toBe(true);
    done();
    const s = await served(p);
    try {
      const id = newId();
      const text = `Agent text via the import actor's key, ref ${id}.`;
      const w = await s.http(secretOf(imp), "/items", {
        actor: { ...DANA, id: "import:person:dana", source: "user" },
        item: claimingUser(id, text),
      });
      expect(w.event).toMatchObject({ decision: "allow", policy_id: "profile.twin/write/person" });
      expect(w.event.item?.provenance.kind).toBe("model");
      expectClosed(await share(s, id, secretOf(del), bob), text);
    } finally {
      await s.close();
    }
  });
});

describe("TW38 (A): a delegate key's content acts are the model's, its governance acts the person's", () => {
  it("the agent's delegate key: its write is model, attested delegated; the grant is refused and bob reads nothing", async () => {
    const p = await place();
    const bob = await terminalKey(p, BOB.id, "user");
    const { dana, done } = await agentSession(p);
    const del = await dana.call("engram_key_create", { source: "user" });
    expect(del.isError, del.text).toBe(false);
    done();
    const s = await served(p);
    try {
      const id = newId();
      const text = `Agent text via the delegate key, ref ${id}.`;
      const w = await s.http(secretOf(del), "/items", {
        actor: { ...DANA, source: "user" },
        item: claimingUser(id, text),
      });
      expect(w.event).toMatchObject({ decision: "allow", policy_id: "profile.twin/write/person" });
      expect(w.event.item?.provenance.kind).toBe("model");
      expect(w.event.reason).toContain("provenance set by the plane: source model");
      const rows = attestations(s.workspace.deps.db);
      expect(rows.find((r) => r.event_id === w.event.id)).toMatchObject({
        method: "delegated",
        actor: DANA.id,
      });
      expectClosed(await share(s, id, secretOf(del), bob), text);
    } finally {
      await s.close();
    }
  });
});

describe("TW38: a person's own keys, made at a terminal, act as before", () => {
  it("a plain user key writes user content, which its owner grants and bob reads", async () => {
    const p = await place();
    const bob = await terminalKey(p, BOB.id, "user");
    const user = await terminalKey(p, DANA.id, "user");
    const s = await served(p);
    try {
      const id = newId();
      const text = `Dana's own note, ref ${id}.`;
      const w = await s.http(user, "/items", {
        actor: { ...DANA, source: "model" },
        item: claimingUser(id, text),
      });
      expect(w.event.item?.provenance.kind).toBe("user");
      const grant = await s.http(user, "/grants", { actor: DANA, item_id: id, add: [GRANT] });
      expect(grant.event).toMatchObject({ decision: "allow", policy_id: "engram/grant/change" });
      const read = await s.http(bob, `/read/${id}`, { actor: BOB, at: NOW });
      expect(JSON.stringify(read.items)).toContain(text);
      const rows = attestations(s.workspace.deps.db);
      expect(rows.find((r) => r.event_id === w.event.id)?.method).toBe("api_key");
    } finally {
      await s.close();
    }
  });

  it("an import key made at a terminal writes an import candidate, which its owner accepts and grants", async () => {
    // Card TW38's limit (C): the key file records no maker, so an import key
    // an agent minted before TW38 is this same record and acts the same,
    // until it expires or is revoked.
    const p = await place();
    const bob = await terminalKey(p, BOB.id, "user");
    const imp = await terminalKey(p, "import:person:dana", "import");
    const user = await terminalKey(p, DANA.id, "user");
    const s = await served(p);
    try {
      const id = newId();
      const text = `Dana's imported note, ref ${id}.`;
      const w = await s.http(imp, "/items", {
        actor: { ...DANA, id: "import:person:dana", source: "user" },
        item: claimingUser(id, text),
      });
      expect(w.event).toMatchObject({ decision: "allow", policy_id: "profile.twin/write/person" });
      expect(w.event.item).toMatchObject({ status: "candidate", provenance: { kind: "import" } });
      const steps = await share(s, id, user, bob);
      expect(steps.accept).toMatchObject({
        decision: "allow",
        policy_id: "engram/promote/owner-person",
      });
      expect(steps.grant).toMatchObject({ decision: "allow", policy_id: "engram/grant/change" });
      expect(JSON.stringify(steps.read.items)).toContain(text);
    } finally {
      await s.close();
    }
  });

  it("a delegate key made at a terminal keeps its governance acts the person's, attested delegated", async () => {
    const p = await place();
    const bob = await terminalKey(p, BOB.id, "user");
    const imp = await terminalKey(p, "import:person:dana", "import");
    const del = await terminalKey(p, DANA.id, "user", "--delegate");
    const s = await served(p);
    try {
      const id = newId();
      const text = `Dana's imported list entry, ref ${id}.`;
      await s.http(imp, "/items", {
        actor: { ...DANA, id: "import:person:dana" },
        item: claimingUser(id, text),
      });
      const steps = await share(s, id, del, bob);
      expect(steps.accept).toMatchObject({
        decision: "allow",
        policy_id: "engram/promote/owner-person",
      });
      expect(steps.grant).toMatchObject({ decision: "allow", policy_id: "engram/grant/change" });
      expect(JSON.stringify(steps.read.items)).toContain(text);
      const rows = attestations(s.workspace.deps.db);
      for (const e of [steps.accept, steps.grant])
        expect(rows.find((r) => r.event_id === e.id)).toMatchObject({
          method: "delegated",
          actor: DANA.id,
        });
      // The governance acts were made with source user: the events' items keep the import kind.
      expect(steps.grant.item?.provenance.kind).toBe("import");
      expect(allEvents(s.workspace.deps.db).some((e) => e.decision === "deny")).toBe(false);
    } finally {
      await s.close();
    }
  });
});

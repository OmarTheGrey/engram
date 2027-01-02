// Card GV54, item 20: a store record the policy keeps out of the log is told
// at every read of the store's owner, with its file, rule and reason, whoever's
// adoption refused it first, and never counted as in the log. One deny event is
// all the log ever holds of it, and nobody but the owner is told.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  allEvents,
  keepDigestKey,
  loadPreset,
  migrate,
  openSqlite,
} from "@engram/core";
import { afterEach, describe, expect, it } from "vitest";
import { tempFolder } from "../../../scripts/test/temp.ts";
import {
  type AdoptionOptions,
  adoptionRefusedReporter,
  createApp,
  type LocalWorkspace,
  openWorkspace,
  STORE_STAMPS_ENV,
  workspaceOf,
} from "../src/index.ts";

const SECRET = "the runner pushes with ghp_a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8";
const NOW = "2027-01-02T12:00:00.000Z";
const person = (name: string, more: string[] = []): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...more],
  source: "user",
});
const undo: (() => void)[] = [];
afterEach(() => {
  for (const f of undo.splice(0).reverse()) f();
});

function folder() {
  const dir = tempFolder("engram-refused-");
  const root = join(dir, "memory");
  mkdirSync(root);
  const policy = join(dir, "policy.yaml");
  writeFileSync(
    policy,
    JSON.stringify({ ...loadPreset("medium"), content_guards: { secrets: "block" } }),
  );
  return { dir, root, policy };
}
let n = 0;
function open(
  at: ReturnType<typeof folder>,
  env: Record<string, string> = {},
  adoption?: AdoptionOptions,
) {
  const ws = openWorkspace({
    ...{ store: "files", root: at.root, owner: "dana", db: join(at.dir, "engram.db") },
    ...{ cwd: at.dir, home: at.dir, env, policy: at.policy },
    newId: () => `01920000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
    ...(adoption === undefined ? {} : { adoption }),
  });
  undo.push(() => ws.close());
  return ws;
}
interface Refused {
  item_id: string;
  key: string;
  reason: string;
  policy_id: string;
}
interface Told {
  listed: number;
  allowed: number;
  denied: number;
  unchanged: number;
  refused: number;
  denials: Refused[];
  refused_by_rule: Record<string, number>;
  refusals: Refused[];
  refusals_more: number;
}
async function read(ws: LocalWorkspace, as = person("dana"), path = "/api/v1/read", body = {}) {
  const app = createApp(ws, { port: 7313, now: () => NOW, auth: { mode: "insecure-loopback" } });
  const res = await app.request(`http://127.0.0.1:7313${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ actor: as, ...body }),
  });
  const text = await res.text();
  expect(res.status, text).toBe(200);
  return { text, adoption: (JSON.parse(text).sync?.adoption ?? null) as Told | null };
}
const denies = (ws: LocalWorkspace) =>
  allEvents(ws.deps.db).filter((e) => e.op === "write" && e.decision === "deny");

describe("a store record the policy refuses", () => {
  // Read whole each time, and by what the plane remembers of each file.
  for (const stamps of ["on", "off"])
    it(`is named to the store's owner at every read, and the log holds one deny (stamps ${stamps})`, async () => {
      const at = folder();
      writeFileSync(join(at.root, "fine.md"), "The release freeze starts on Friday.");
      writeFileSync(join(at.root, "runner.md"), SECRET);
      const ws = open(at, { [STORE_STAMPS_ENV]: stamps });
      const first = (await read(ws)).adoption as Told;
      expect(first).toMatchObject({ listed: 2, allowed: 1, denied: 1, unchanged: 0, refused: 0 });
      expect(first.denials).toMatchObject([{ key: "runner.md", policy_id: "engram/write/secret" }]);
      expect(first.refusals).toEqual([]);
      for (const path of ["/api/v1/read", "/api/v1/scopes"]) {
        const next = (await read(ws, person("dana"), path)).adoption as Told;
        expect(next).toMatchObject({ listed: 2, allowed: 0, denied: 0, unchanged: 1, refused: 1 });
        expect(next.refusals).toEqual(first.denials);
      }
      expect(denies(ws)).toHaveLength(1);
      // Another process, which remembers nothing of the first.
      const other = open(at, { [STORE_STAMPS_ENV]: stamps });
      expect((await read(other)).adoption?.refusals).toEqual(first.denials);
      expect(denies(other)).toHaveLength(1);
      // Mended, it is in memory, and no longer told.
      writeFileSync(join(at.root, "runner.md"), "The runner pushes with a deploy key, kept apart.");
      expect((await read(other)).adoption).toMatchObject({ allowed: 1, refused: 0, refusals: [] });
    });

  it("is told though the server's own pass met it first, which says so by count and rule alone", async () => {
    const at = folder();
    writeFileSync(join(at.root, "runner.md"), SECRET);
    writeFileSync(join(at.root, "second.md"), `${SECRET} and again`);
    const said: string[] = [];
    const ws = open(
      at,
      {},
      {
        clock: { now: () => 0, every: () => () => undefined },
        now: () => NOW,
        onRefused: adoptionRefusedReporter({ label: "engram serve", err: (s) => said.push(s) }),
      },
    );
    for (let k = 0; k < 3; k++) await ws.adoption?.tick();
    expect(said).toEqual([
      "engram serve: 2 records of the memory store were refused when last judged: 2 under engram/write/secret; until their content changes and they are judged again, memory holds an earlier version or none; a read by the store's owner names them and why\n",
    ]);
    const told = (await read(ws)).adoption as Told;
    expect(told).toMatchObject({ listed: 2, denied: 0, unchanged: 0, refused: 2 });
    expect(told.refusals.map((r) => r.key).sort()).toEqual(["runner.md", "second.md"]);
    for (const r of told.refusals) expect(r.reason).not.toContain("ghp_");
    expect(denies(ws)).toHaveLength(2);
    // One mended: the line is said again, and once more when none is left.
    writeFileSync(join(at.root, "second.md"), "Nothing to hide here.");
    await ws.adoption?.tick();
    rmSync(join(at.root, "runner.md"));
    await ws.adoption?.tick();
    await ws.adoption?.tick();
    expect(said.slice(1)).toEqual([
      "engram serve: 1 record of the memory store was refused when last judged: 1 under engram/write/secret; until its content changes and it is judged again, memory holds an earlier version or none; a read by the store's owner names them and why\n",
      "engram serve: no record of the memory store is refused any more\n",
    ]);
  });

  it("is told to nobody else: a colleague's answer is what it is over a store with none", async () => {
    const answers = [];
    for (const hides of [true, false]) {
      const at = folder();
      writeFileSync(join(at.root, "fine.md"), "The release freeze starts on Friday.");
      if (hides) writeFileSync(join(at.root, "runner.md"), SECRET);
      const ws = open(at);
      await read(ws);
      for (const who of [person("eve"), person("sam", ["person:dana"])]) {
        const r = await read(ws, who, "/api/v1/read", { text: "nothing of the kind" });
        expect(r.adoption).toBeNull();
        expect(r.text).not.toMatch(/runner\.md|refus|secret/);
        answers.push(r.text.replaceAll(/01920000-[-0-9a-f]+/g, "id").replaceAll(/"seq":\d+/g, ""));
      }
    }
    expect(answers.slice(0, 2)).toEqual(answers.slice(2));
  });

  // The review's B1: the same person in a role is another reader, whose own
  // timeline shows nothing of the person scope.
  for (const source of ["user", "model"] as const)
    it(`is told to nobody in a role context of the owner's own id, acting as ${source}`, async () => {
      const at = folder();
      writeFileSync(join(at.root, "runner.md"), SECRET);
      const ws = open(at);
      const role = {
        ...person("dana"),
        level: "role" as const,
        memberships: ["role:lead"],
        source,
      };
      // Met first by the role's own read, and then standing.
      for (let k = 0; k < 2; k++)
        for (const path of ["/api/v1/read", "/api/v1/scopes"]) {
          const r = await read(ws, role, path);
          expect(r.adoption).toBeNull();
          expect(r.text).not.toMatch(/runner\.md|refus|secret/);
        }
      expect((await read(ws)).adoption).toMatchObject({ refused: 1, refusals_more: 0 });
      // What her scope's own sweep retires it still retires, whoever of her reads.
      const old = {
        ...{ id: "01920000-0000-7000-8000-000000999999", class: "semantic", scope: "person:dana" },
        ...{ owner: "person:dana", content: "old", confidence: 0.9, ttl: 60, grants: [] },
        ...{ valid_from: "2026-01-01T00:00:00.000Z", valid_to: null, version: 1, lineage: [] },
        provenance: {
          kind: "user",
          ref: "x",
          hash: `sha256:${"0".repeat(64)}`,
          actor: "person:dana",
        },
        ...{ status: "active", store_ref: null, schema_version: 1 },
      };
      const wrote = await ws.plane.write(person("dana"), old as never, "2026-01-01T00:00:01.000Z");
      expect(wrote.event.decision, wrote.event.reason).toBe("allow");
      await read(ws, role);
      const last = allEvents(ws.deps.db).findLast((e) => e.item_id === old.id);
      expect([last?.op, last?.decision]).toEqual(["retire", "allow"]);
    });

  // The review's B2: told at every read, so a store full of them must not fill one.
  it("takes the same room in an answer at 10,000 as at 60: the whole count, the rules, and fifty of them", async () => {
    const size = async (many: number) => {
      const db = openSqlite(":memory:");
      migrate(db);
      const adapter = createFakeAdapter({ survey: { stamps: new Map(), reads: [] } });
      let k = 0;
      const ids = (i: number) => `01930000-0000-7000-8000-${String(i).padStart(12, "0")}`;
      const workspace = workspaceOf(
        {
          ...{ db, adapter, policy: loadPreset("medium") },
          digest: keepDigestKey(db, { newKey: () => new Uint8Array(32).fill(7) }),
          newId: () => ids(900_000 + ++k),
        },
        { store: { name: "fake", root: "", adapter, owner: "dana", scope: "person:dana" } },
      );
      for (let i = many; i >= 1; i--)
        await adapter.write({
          ...{ id: ids(i), class: "semantic", scope: "person:dana", owner: "person:dana" },
          ...{ content: `memory ${i}`, confidence: 0.1, ttl: null, grants: [], version: 1 },
          ...{ valid_from: "2026-10-01T00:00:00.000Z", valid_to: null, lineage: [] },
          provenance: {
            kind: "user",
            ref: "x",
            hash: `sha256:${"0".repeat(64)}`,
            actor: "person:dana",
          },
          ...{ status: "active", store_ref: null, schema_version: 1 },
        } as never);
      await read(workspace as never);
      const r = await read(workspace as never, person("dana"), "/api/v1/read", { text: "none" });
      const a = r.adoption as Told;
      expect(a).toMatchObject({ listed: many, denied: 0, unchanged: 0, refused: many });
      expect(a.refused_by_rule).toEqual({ "preset.medium/write/person": many });
      expect(a.refusals.map((x) => x.item_id)).toEqual(
        Array.from({ length: 50 }, (_, i) => ids(i + 1)),
      );
      expect(a.refusals_more).toBe(many - 50);
      db.close();
      return Buffer.byteLength(r.text);
    };
    const [few, many] = [await size(60), await size(10_000)];
    // Longer by the digits of its counts alone.
    expect(Math.abs(many - few)).toBeLessThan(40);
  }, 120_000);

  // A record is judged again after any write under its id, refused ones too.
  it("stays told when a stranger tries a write under its id", async () => {
    const at = folder();
    writeFileSync(join(at.root, "runner.md"), SECRET);
    const ws = open(at);
    const [refused] = ((await read(ws)).adoption as Told).denials;
    const eve = person("eve");
    const tried = await ws.plane.write(
      eve,
      {
        ...{ id: refused?.item_id as string, class: "semantic", scope: "person:dana" },
        ...{ owner: eve.id, content: "mine now", confidence: 0.9, valid_from: NOW },
        ...{ valid_to: null, ttl: null, grants: [], version: 1, lineage: [], status: "active" },
        provenance: {
          ...{ kind: "user", ref: "x", hash: `sha256:${"0".repeat(64)}`, actor: eve.id },
        },
        ...{ store_ref: null, schema_version: 1 },
      } as never,
      NOW,
    );
    expect(tried.event.decision).toBe("deny");
    expect((await read(ws)).adoption).toMatchObject({ denied: 1, denials: [{ key: "runner.md" }] });
    for (let k = 0; k < 2; k++)
      expect((await read(ws)).adoption).toMatchObject({
        ...{ denied: 0, refused: 1, refusals: [{ key: "runner.md" }] },
      });
    // Its first refusal, the stranger's own, and the one judged after it.
    expect(denies(ws)).toHaveLength(3);
  });
});

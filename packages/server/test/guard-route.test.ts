// POST /guard (card GV1; ADR 0073 decisions 3, 6 and 7): the guard served.
// The route runs no adoption and no sweep before the guard (an instrumented
// files store's `list` is never called on the request path); its response
// holds no event, so no dense `seq`, no sync report and no chain head; and
// the workspace adopts the store's own memories in the background at a stated
// interval, which the response states as the age of the last adoption. The
// interval runs here on an injected clock, so nothing waits on a real timer.
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createFakeAdapter, createFilesAdapter } from "@engram/adapters";
import {
  type Actor,
  type Adapter,
  allEvents,
  type DecisionSpan,
  eventAttestations,
  loadPreset,
  type MemoryItem,
  migrate,
  openSqlite,
  parsePolicy,
  readGuard,
  verifyChain,
} from "@engram/core";
import { afterAll, describe, expect, it } from "vitest";
import { tempFolder } from "../../../scripts/test/temp.ts";
import { createApp } from "../src/app.ts";
import { attestations, attested, attestingDb } from "../src/attest.ts";
import { UNRESOLVED_AUDIENCE } from "../src/auth.ts";
import { GuardAdoption, GuardResponse } from "../src/contract.ts";
import { type DecisionSink, startExport } from "../src/export.ts";
import { ROUTE_ACTS, ROUTES } from "../src/routes.ts";
import {
  ADOPTION_INTERVAL_MS,
  type AdoptionClock,
  backgroundAdoption,
  openWorkspace,
  workspaceOf,
} from "../src/workspace.ts";

const NOW = "2026-10-29T12:00:00.000Z";
const MEMORY_DIR = resolve(
  fileURLToPath(import.meta.url),
  "../../../../fixtures/stores/claude-code-memory",
);
const INSPECTOR = resolve(
  fileURLToPath(import.meta.url),
  "../../../../fixtures/workspaces/inspector",
);

const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:core"],
  source: "user",
};
const sam: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam", "team:core"],
  source: "user",
};

const dirs: string[] = [];
afterAll(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

/** A files store that counts the calls the plane makes on it; a fake around the real adapter, not a mock. */
function instrumented(inner: Adapter) {
  const calls = { list: 0, search: 0, write: 0 };
  const wrapped: Adapter = {
    ...inner,
    list: (scope) => {
      calls.list++;
      return inner.list(scope);
    },
    write: (item) => {
      calls.write++;
      return inner.write(item);
    },
    ...(inner.search
      ? {
          search: (query: string, scopes: readonly string[]) => {
            calls.search++;
            return inner.search?.(query, scopes) ?? Promise.resolve([]);
          },
        }
      : {}),
  };
  return { adapter: wrapped, calls };
}

/** A clock the test moves: `now` in milliseconds, and the one interval it was asked for. */
function manualClock() {
  let t = 0;
  const scheduled: { ms: number; run: () => void; cancelled: boolean }[] = [];
  const clock: AdoptionClock = {
    now: () => t,
    every: (ms, run) => {
      const entry = { ms, run, cancelled: false };
      scheduled.push(entry);
      return () => {
        entry.cancelled = true;
      };
    },
  };
  return {
    clock,
    scheduled,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

/** A workspace over a temporary copy of the Claude Code memory fixture, served in process. */
async function storeWorkspace(
  options: {
    loop?: boolean;
    timer?: () => number;
    /** A store around the files store: a hung or a failing one. */
    adapter?: (inner: Adapter) => Adapter;
    /** Serve the log through the attesting handle (attest.ts). */
    attest?: boolean;
  } = {},
) {
  const root = tempFolder("engram-gv1-");
  dirs.push(root);
  await copyFile(
    join(MEMORY_DIR, "project_release_freeze.md"),
    join(root, "project_release_freeze.md"),
  );
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const files = createFilesAdapter({
    root,
    owner: "dana",
    importValidFrom: "2026-10-01T00:00:00.000Z",
  });
  const { adapter: counted, calls } = instrumented(files);
  const adapter = options.adapter === undefined ? counted : options.adapter(counted);
  const manual = manualClock();
  const workspace = workspaceOf(
    {
      db: options.attest === true ? attestingDb(db) : db,
      adapter,
      policy: loadPreset("medium"),
      newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
      ...(options.timer === undefined ? {} : { timer: options.timer }),
    },
    {
      store: { name: "files", root, adapter, owner: "dana", scope: "person:dana" },
      ...(options.loop === false ? {} : { adoption: { clock: manual.clock, now: () => NOW } }),
    },
  );
  const app = createApp(workspace, { port: 7313, now: () => NOW });
  const post = async (path: string, body: unknown) => {
    const response = await app.fetch(
      new Request(`http://127.0.0.1:7313/api/v1${path}`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
      }),
    );
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
  return { root, workspace, calls, manual, post };
}

/** Every key of a JSON value, at any depth. */
const keysDeep = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap(keysDeep)
    : value === null || typeof value !== "object"
      ? []
      : Object.entries(value).flatMap(([k, v]) => [k, ...keysDeep(v)]);

describe("POST /guard", () => {
  it("is a content route of the table", () => {
    expect(ROUTES.find((r) => r.id === "guard")).toMatchObject({ method: "post", path: "/guard" });
    expect(ROUTE_ACTS.guard).toBe("content");
  });

  it("runs no adoption and no sweep on the request path; a read on the same workspace does", async () => {
    const { calls, post, workspace } = await storeWorkspace({ loop: false });
    const before = workspace.plane.events().length;
    for (const actor of [dana, sam]) {
      const r = await post("/guard", { actor, question: "release freeze" });
      expect(r.status, actor.id).toBe(200);
    }
    expect(calls.list).toBe(0);
    expect(calls.write).toBe(0);
    // Two guards, two read events, and nothing else: no retire, no adoption write.
    const appended = workspace.plane.events().slice(before);
    expect(appended.map((e) => e.op)).toEqual(["read", "read"]);
    for (const e of appended) expect(readGuard(e)).not.toBeNull();
    // The positive control: the read route adopts the store's whole scope first.
    expect((await post("/read", { actor: sam, text: "release freeze" })).status).toBe(200);
    expect(calls.list).toBeGreaterThan(0);
  });

  it("answers the guard's fields and no event: no seq, no sync report, no chain head", async () => {
    const { post, workspace } = await storeWorkspace({ loop: false });
    const r = await post("/guard", { actor: dana, question: "release freeze", k: 3 });
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(
      [
        "adoption",
        "complete",
        "cut",
        "decision_id",
        "explanations",
        "filtered",
        "items",
        "policy",
        "policy_id",
      ].sort(),
    );
    const keys = keysDeep(r.body);
    for (const forbidden of ["event", "seq", "sync", "chain", "head", "prev_hash", "hash_chain"])
      expect(keys, forbidden).not.toContain(forbidden);
    // The decision id is the read event the guard appended, its rows the items returned.
    const event = workspace.plane.events().find((e) => e.id === r.body.decision_id);
    expect(event).toMatchObject({ op: "read", actor: dana.id, ts: NOW });
    expect(r.body).toMatchObject({ complete: true, adoption: null, policy: "preset.medium v1" });
    // Fix pass, finding 8: `complete` is a boolean in the contract, so card GV7's false breaks no client.
    expect(GuardResponse.shape.complete.safeParse(false).success).toBe(true);
  });

  it("fix pass, finding 1: answers no stage timing, even when the plane has a timer; the decision export's span carries them", async () => {
    let t = 0;
    const { post, workspace } = await storeWorkspace({ loop: false, timer: () => (t += 2) });
    const sent: DecisionSpan[] = [];
    const sink: DecisionSink = {
      label: "test",
      send: (spans) => {
        sent.push(...spans);
      },
      close: async () => undefined,
    };
    const app = createApp(workspace, {
      port: 7313,
      now: () => NOW,
      decisions: startExport(workspace.deps.db, [sink]),
    });
    const response = await app.fetch(
      new Request("http://127.0.0.1:7313/api/v1/guard", {
        method: "POST",
        body: JSON.stringify({ actor: sam, question: "release freeze" }),
        headers: { "content-type": "application/json" },
      }),
    );
    const body = (await response.json()) as Record<string, unknown>;
    const keys = keysDeep(body);
    for (const forbidden of ["timings", "resolve", "fetch", "filter", "rank", "record"])
      expect(keys, forbidden).not.toContain(forbidden);
    expect(JSON.stringify(body)).not.toMatch(/_ms"|timing/);
    // The operator's export, turned on here, is where the times go: flushed
    // after the answer, in the next turn of the event loop (card GV23's fix pass).
    await new Promise<void>((done) => setImmediate(done));
    const span = sent.find((s) => s.attributes["engram.event.id"] === body.decision_id);
    expect(span?.attributes).toMatchObject({
      "engram.guard.resolve_ms": 2,
      "engram.guard.fetch_ms": 2,
      "engram.guard.filter_ms": 2,
      "engram.guard.rank_ms": 2,
      "engram.guard.record_ms": 2,
    });
    void post;
  });

  it("fix pass, finding 1: two logs that agree on what the asker may read answer it the same whole response", async () => {
    const answerOn = async (hidden: number) => {
      const db = openSqlite(":memory:");
      migrate(db);
      let n = 0;
      let t = 0;
      const workspace = workspaceOf({
        db,
        adapter: createFakeAdapter(),
        policy: loadPreset("medium"),
        newId: () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
        // A timer that charges every hidden item to the stages that scan the log.
        timer: () => (t += 1 + hidden),
      });
      const write = (actor: Actor, id: string, scope: string, content: string) =>
        workspace.plane.write(
          actor,
          {
            id,
            class: "semantic",
            scope,
            owner: actor.id,
            content,
            provenance: {
              kind: "user",
              ref: "gv1",
              hash: `sha256:${"0".repeat(64)}`,
              actor: actor.id,
            },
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
          } as unknown as MemoryItem,
          "2026-10-20T00:00:00.000Z",
        );
      await write(
        dana,
        "01970000-0000-7000-8000-000000000001",
        "team:core",
        "The release freeze starts on Friday.",
      );
      await write(
        sam,
        "01970000-0000-7000-8000-000000000002",
        "person:sam",
        "Sam's freeze checklist.",
      );
      // What the asker may not read: dana's own scope, on the release freeze too.
      for (let i = 0; i < hidden; i++)
        await write(
          dana,
          `01970000-0000-7000-8000-${String(1000 + i).padStart(12, "0")}`,
          "person:dana",
          `Dana's private freeze note ${i}.`,
        );
      const app = createApp(workspace, { port: 7313, now: () => NOW });
      const response = await app.fetch(
        new Request("http://127.0.0.1:7313/api/v1/guard", {
          method: "POST",
          body: JSON.stringify({ actor: sam, question: "freeze", k: 5 }),
          headers: { "content-type": "application/json" },
        }),
      );
      const text = await response.text();
      const decision = (JSON.parse(text) as { decision_id: string }).decision_id;
      return text.replaceAll(decision, "<decision>");
    };
    const small = await answerOn(0);
    expect(JSON.parse(small).items).toHaveLength(2);
    expect(await answerOn(40)).toBe(small);
  });

  it("returns the first k of what POST /read returns for the same text, without adopting", async () => {
    const { post } = await storeWorkspace({ loop: false });
    // The read adopts the memory file into dana's person scope, then the guard reads the log as it stands.
    const read = await post("/read", { actor: dana, text: "release freeze" });
    const guard = await post("/guard", { actor: dana, question: "release freeze", k: 1 });
    const readItems = read.body.items as MemoryItem[];
    expect(readItems.length).toBeGreaterThan(0);
    expect(guard.body.items).toEqual(readItems.slice(0, 1));
    expect(guard.body.explanations).toEqual((read.body.explanations as unknown[]).slice(0, 1));
    expect(guard.body.filtered).toBe(read.body.filtered);
  });

  it("refuses a k outside 1 to 100 (400); card GV7: a deadline on a plane with no timer (400), and answers one on a plane with one", async () => {
    const { post } = await storeWorkspace({ loop: false });
    for (const k of [0, 101, 1.5])
      expect((await post("/guard", { actor: sam, question: "freeze", k })).status, String(k)).toBe(
        400,
      );
    const deadline = await post("/guard", { actor: sam, question: "freeze", deadline_ms: 20 });
    expect(deadline.status).toBe(400);
    expect(JSON.stringify(deadline.body)).toMatch(/injected timer/);
    const timed = await storeWorkspace({ loop: false, timer: () => 0 });
    const answered = await timed.post("/guard", {
      actor: sam,
      question: "freeze",
      deadline_ms: 20,
    });
    expect(answered.status).toBe(200);
    expect(answered.body).toMatchObject({ complete: true, cut: null });
    // Card GV10: a purpose the policy does not list (it lists none) is refused, 400.
    const purpose = await post("/guard", { actor: sam, question: "freeze", purpose: "audit" });
    expect(purpose.status).toBe(400);
    expect(JSON.stringify(purpose.body)).toContain("lists no purposes");
    // Card GV34: this workspace holds no credentials, so an audience resolves to no one and
    // the guard is refused whole, 400 (packages/server/test/audience.test.ts tests the rest).
    const audience = await post("/guard", { actor: sam, question: "freeze", audience: [dana.id] });
    expect(audience.status).toBe(400);
    expect(audience.body).toMatchObject({ error: { message: UNRESOLVED_AUDIENCE } });
    // A request names no time of its own, as every route's.
    expect((await post("/guard", { actor: sam, question: "freeze", at: NOW })).status).toBe(400);
  });

  it("card GV40: with candidates, the subset the actor may read in the retriever's order; a hidden id answers as an unknown one", async () => {
    const { post, workspace } = await storeWorkspace({ loop: false });
    const own = (actor: Actor, n: number, scope: string, content: string) =>
      workspace.plane.write(
        actor,
        {
          id: `01970000-0000-7000-8000-${String(n).padStart(12, "0")}`,
          class: "semantic",
          scope,
          owner: actor.id,
          content,
          provenance: {
            kind: "user",
            ref: "gv40",
            hash: `sha256:${"0".repeat(64)}`,
            actor: actor.id,
          },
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
        } as unknown as MemoryItem,
        "2026-10-20T00:00:00.000Z",
      );
    const id = (n: number) => `01970000-0000-7000-8000-${String(n).padStart(12, "0")}`;
    await own(dana, 1, "team:core", "The release freeze starts on Friday.");
    await own(dana, 2, "team:core", "Rollbacks need two approvals.");
    // Dana's own scope: sam never reads it.
    await own(dana, 3, "person:dana", "Dana's private salary note.");
    const unknown = id(99);
    const ask = async (candidates: string[], k?: number) => {
      const r = await post("/guard", {
        actor: sam,
        question: "what should I know",
        candidates,
        ...(k === undefined ? {} : { k }),
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return r.body;
    };
    const g = await ask([id(2), id(3), unknown, id(1)]);
    expect((g.items as MemoryItem[]).map((i) => i.id)).toEqual([id(2), id(1)]);
    expect((g.explanations as { score: unknown }[]).map((e) => e.score)).toEqual([
      { total: 1, components: { relevance: 1 } },
      { total: 0.5, components: { relevance: 0.5 } },
    ]);
    // The answer's fields are the guard's, and its event records the counts.
    expect(Object.keys(g).sort()).toEqual(
      [
        "adoption",
        "complete",
        "cut",
        "decision_id",
        "explanations",
        "filtered",
        "items",
        "policy",
        "policy_id",
      ].sort(),
    );
    const event = workspace.plane.events().find((e) => e.id === g.decision_id);
    expect(readGuard(event as NonNullable<typeof event>)).toEqual({
      cut: null,
      candidates: { proposed: 4, admitted: 2 },
    });
    // A hidden id and an unknown one: the same answer but for the decision id.
    const without = (body: Record<string, unknown>) => ({ ...body, decision_id: "<decision>" });
    expect(without(await ask([id(1), id(3)]))).toEqual(without(await ask([id(1), unknown])));
    // Capped at k after ranking.
    expect(((await ask([id(2), id(1)], 1)).items as MemoryItem[]).map((i) => i.id)).toEqual([
      id(2),
    ]);
    // More ids than the limit, or one that is not an item id: refused (400) before the log moves.
    const before = workspace.plane.events().length;
    const many = Array.from({ length: 201 }, (_, n) => id(1000 + n));
    for (const candidates of [many, [id(1), "not-an-id"]])
      expect((await post("/guard", { actor: sam, question: "freeze", candidates })).status).toBe(
        400,
      );
    expect(workspace.plane.events().length).toBe(before);
  });
});

describe("the background adoption", () => {
  it("adopts at start and then at its interval on the injected clock, and the guard states its age", async () => {
    const { root, calls, manual, post, workspace } = await storeWorkspace();
    const adoption = workspace.adoption;
    if (adoption === undefined) throw new Error("no background adoption");
    expect(ADOPTION_INTERVAL_MS).toBe(60_000);
    expect(adoption.interval_ms).toBe(ADOPTION_INTERVAL_MS);
    // Before it starts, nothing has been adopted and the age is unknown.
    const cold = await post("/guard", { actor: dana, question: "release freeze" });
    expect(cold.body.items).toEqual([]);
    expect(cold.body.adoption).toEqual({ interval_ms: 60_000, age_ms: null });
    expect(calls.list).toBe(0);

    await adoption.start();
    expect(manual.scheduled.map((s) => s.ms)).toEqual([60_000]);
    expect(calls.list).toBe(1);
    manual.advance(30_000);
    const warm = await post("/guard", { actor: dana, question: "release freeze" });
    expect((warm.body.items as MemoryItem[]).map((i) => i.provenance.kind)).toEqual(["import"]);
    expect(warm.body.adoption).toEqual({ interval_ms: 60_000, age_ms: 30_000 });
    // A guard never adopts: a memory added to the folder waits for the next pass.
    await writeFile(
      join(root, "project_freeze_room.md"),
      "---\nname: Freeze room\ndescription: the release freeze war room\nmetadata:\n  type: project\n---\n\nThe release freeze war room is on the third floor.\n",
    );
    const stale = await post("/guard", { actor: dana, question: "release freeze" });
    expect((stale.body.items as MemoryItem[]).length).toBe(1);
    expect(calls.list).toBe(1);

    manual.advance(30_000);
    await adoption.tick();
    expect(calls.list).toBe(2);
    const fresh = await post("/guard", { actor: dana, question: "release freeze" });
    expect((fresh.body.items as MemoryItem[]).length).toBe(2);
    expect(fresh.body.adoption).toEqual({ interval_ms: 60_000, age_ms: 0 });
    // A colleague reads none of dana's person scope, adopted or not.
    expect((await post("/guard", { actor: sam, question: "release freeze" })).body.items).toEqual(
      [],
    );

    await adoption.stop();
    expect(manual.scheduled[0]?.cancelled).toBe(true);
  });

  it("follow-up, item 1: serves the age in whole seconds, rounded down, the same to every asker; age() keeps the exact value", async () => {
    const { manual, post, workspace } = await storeWorkspace();
    const adoption = workspace.adoption;
    if (adoption === undefined) throw new Error("no background adoption");
    await adoption.start();
    // A pass's phase moves with how much the owner's scope holds: no asker is told it below a second.
    for (const [step, exact, served] of [
      [999, 999, 0],
      [1_000, 1_999, 1_000],
      [998.25, 2_997.25, 2_000],
    ] as const) {
      manual.advance(step);
      expect(adoption.age()).toBe(exact);
      for (const actor of [dana, sam]) {
        const r = await post("/guard", { actor, question: "release freeze" });
        expect(r.body.adoption, `${actor.id} at ${exact}`).toEqual({
          interval_ms: 60_000,
          age_ms: served,
        });
      }
    }
    // The contract states it: a whole number of seconds, in milliseconds.
    expect(GuardAdoption.shape.age_ms.safeParse(1_500).success).toBe(false);
    expect(GuardAdoption.shape.age_ms.safeParse(2_000).success).toBe(true);
    expect(GuardAdoption.shape.age_ms.safeParse(null).success).toBe(true);
    await adoption.stop();
  });

  it("follow-up, item 3: two sessions' loops on one log and one store, interleaved, adopt each record once, never throw, and the chain verifies", async () => {
    const home = tempFolder("engram-gv1-two-");
    dirs.push(home);
    const root = join(home, "mem");
    await mkdir(root);
    await copyFile(
      join(MEMORY_DIR, "project_release_freeze.md"),
      join(root, "project_release_freeze.md"),
    );
    const log = join(home, "engram.db");
    const failed: unknown[] = [];
    // Each session as engram mcp opens it: its own process's ids, its own clock.
    const session = (n: string) => {
      const manual = manualClock();
      let next = 0;
      const ws = openWorkspace({
        db: log,
        store: "files",
        root,
        owner: "dana",
        importValidFrom: "2026-10-01T00:00:00.000Z",
        cwd: home,
        home,
        env: {},
        newId: () => `0198000${n}-0000-7000-8000-${String(++next).padStart(12, "0")}`,
        adoption: { clock: manual.clock, now: () => NOW, onError: (e) => failed.push(e) },
      });
      const adoption = ws.adoption;
      if (adoption === undefined) throw new Error("no background adoption");
      return { ws, adoption, manual };
    };
    const a = session("1");
    const b = session("2");
    const memory = (i: number) =>
      writeFile(
        join(root, `project_note_${i}.md`),
        `---\nname: Note ${i}\ndescription: release note ${i}\nmetadata:\n  type: project\n---\n\nRelease note ${i} for the freeze.\n`,
      );
    try {
      // Both open the log, so both first passes run at once.
      a.ws.open();
      b.ws.open();
      expect(a.adoption.pending()).toBeDefined();
      expect(b.adoption.pending()).toBeDefined();
      await Promise.all([a.adoption.pending(), b.adoption.pending()]);
      for (let round = 1; round <= 6; round++) {
        await memory(round);
        if (round % 2 === 0) await memory(100 + round);
        a.manual.advance(60_000);
        b.manual.advance(60_000);
        // The intervals fire in either order, and a tick lands while the other runs.
        const [first, second] = round % 2 === 0 ? [a, b] : [b, a];
        first.manual.scheduled[0]?.run();
        second.manual.scheduled[0]?.run();
        // Both passes are running at once, on two handles of one log.
        expect(first.adoption.pending()).toBeDefined();
        expect(second.adoption.pending()).toBeDefined();
        const extra = round % 3 === 0 ? first.adoption.tick() : Promise.resolve();
        await Promise.all([first.adoption.pending(), second.adoption.pending(), extra]);
      }
      // One more pass each, apart, so whatever one deferred the other has seen.
      await a.adoption.tick();
      await b.adoption.tick();
      expect(failed).toEqual([]);
      for (const s of [a, b])
        expect(s.adoption.stats()).toMatchObject({ failures: 0, last_error: null });
      expect(a.adoption.stats().passes).toBeGreaterThan(6);
      expect(b.adoption.stats().passes).toBeGreaterThan(6);
      // Each record of the folder adopted exactly once: one allowed write, one item.
      const db = a.ws.open().db;
      const adopted = allEvents(db).filter(
        (e) => e.op === "write" && e.decision === "allow" && e.item?.store_ref?.adapter === "files",
      );
      const keys = adopted.map((e) => e.item?.store_ref?.key ?? "");
      const files = 1 + 6 + 3;
      expect(new Set(keys).size).toBe(files);
      expect(keys).toHaveLength(files);
      const rows = db.prepare("SELECT count(*) AS n FROM items WHERE status = 'active'").get() as {
        n: number;
      };
      expect(Number(rows.n)).toBe(files);
      // Both handles appended to one chain, which verifies.
      const report = verifyChain(db);
      expect(report.first_break, JSON.stringify(report.first_break)).toBeNull();
      expect(report.counts.unchained).toBe(0);
      expect(report.counts.events).toBe(allEvents(db).length);
    } finally {
      await a.adoption.stop();
      await b.adoption.stop();
      a.ws.close();
      b.ws.close();
    }
  });

  it("runs the interval's own callback, one pass at a time", async () => {
    const { calls, manual, workspace } = await storeWorkspace();
    const adoption = workspace.adoption;
    if (adoption === undefined) throw new Error("no background adoption");
    await adoption.start();
    const [entry] = manual.scheduled;
    if (entry === undefined) throw new Error("nothing scheduled");
    // Two firings while one pass runs make one pass.
    entry.run();
    entry.run();
    await adoption.tick();
    expect(calls.list).toBe(2);
    await adoption.stop();
  });

  it("fix pass, finding 7: a hung store does not hang shutdown: stop waits a bounded time", async () => {
    const { workspace } = await storeWorkspace({
      loop: false,
      adapter: (inner) => ({ ...inner, list: () => new Promise(() => undefined) }),
    });
    const adoption = backgroundAdoption(workspace, {
      clock: manualClock().clock,
      now: () => NOW,
      stop_timeout_ms: 25,
    });
    if (adoption === undefined) throw new Error("no background adoption");
    void adoption.start();
    expect(adoption.pending()).toBeDefined();
    const started = Date.now();
    await adoption.stop();
    expect(Date.now() - started).toBeLessThan(5_000);
    expect(adoption.stats()).toMatchObject({ passes: 0, failures: 0, stopped_hung: true });
  });

  it.each([
    ["the closed log", new Error("database is not open"), false],
    ["a statement of it", new Error("statement has been finalized"), false],
    ["the closed Postgres log", new Error("postgres Db is closed: close() was called"), false],
    ["a failing store", new Error("the disk is gone"), true],
    ["a Postgres log that broke", new Error("postgres Db is closed: no answer in 5 s"), true],
  ])("card GV59e2: a pass the stop gave up on that meets %s", async (_what, error, told) => {
    const failed: unknown[] = [];
    let closed: (e: Error) => void = () => undefined;
    const { workspace } = await storeWorkspace({
      loop: false,
      adapter: (inner) => ({
        ...inner,
        list: () =>
          new Promise((_done, fail) => {
            closed = fail;
          }),
      }),
    });
    const adoption = backgroundAdoption(workspace, {
      clock: manualClock().clock,
      now: () => NOW,
      stop_timeout_ms: 25,
      onError: (e) => failed.push(e),
    });
    if (adoption === undefined) throw new Error("no background adoption");
    const pass = adoption.start();
    await adoption.stop();
    closed(error);
    await pass;
    expect(adoption.stats()).toMatchObject({ failures: 1, stopped_hung: true });
    // Only the stop's own doing is not told.
    expect(failed).toEqual(told ? [error] : []);
  });

  it("fix pass, finding 7: a failed pass is counted, its error kept and handed to onError, and the age is the last good pass's", async () => {
    const failed: unknown[] = [];
    const { workspace } = await storeWorkspace({
      loop: false,
      adapter: (inner) => ({ ...inner, list: () => Promise.reject(new Error("the disk is gone")) }),
    });
    const quiet = backgroundAdoption(workspace, { clock: manualClock().clock, now: () => NOW });
    const loud = backgroundAdoption(workspace, {
      clock: manualClock().clock,
      now: () => NOW,
      onError: (e) => failed.push(e),
    });
    if (quiet === undefined || loud === undefined) throw new Error("no background adoption");
    // With no onError a failure is still counted, never swallowed.
    await quiet.start();
    await quiet.tick();
    expect(quiet.stats()).toMatchObject({
      passes: 0,
      failures: 2,
      last_error: "Error: the disk is gone",
    });
    expect(quiet.age()).toBeNull();
    await loud.start();
    expect(failed).toHaveLength(1);
    expect(loud.stats().failures).toBe(1);
    await quiet.stop();
    await loud.stop();
  });

  it("fix pass, finding 7: a pass is the server's own act, attested so, even when the loop was started inside a request", async () => {
    const { workspace } = await storeWorkspace({ loop: false, attest: true });
    const adoption = backgroundAdoption(workspace, { clock: manualClock().clock, now: () => NOW });
    if (adoption === undefined) throw new Error("no background adoption");
    // Started from inside sam's request: its later passes are never credited to sam.
    await attested(
      { surface: "http", method: "api_key", actor: sam.id, issuer: null, subject: "key-sam" },
      () => adoption.start(),
    );
    await adoption.tick();
    const rows = attestations(workspace.deps.db);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows)
      expect(row).toMatchObject({
        surface: "server",
        method: "background",
        actor: "person:dana",
        issuer: null,
        subject: null,
      });
    // What engram events --attestations shows: the store's owner sees its own
    // store's adoption as the server's act; a colleague is shown none of it.
    const shown = eventAttestations(workspace.deps, dana, NOW).filter(
      (a) => a.status === "attested",
    );
    expect(shown.length).toBeGreaterThan(0);
    for (const a of shown)
      expect(a).toMatchObject({ surface: "server", method: "background", requester: dana.id });
    expect(
      eventAttestations(workspace.deps, sam, NOW).filter((a) => a.method === "background"),
    ).toEqual([]);
    await adoption.stop();
  });
});

describe("the opener", () => {
  it("injects a timer, so a guard on a workspace it opens states real stage timings", async () => {
    const home = tempFolder("engram-gv1-home-");
    dirs.push(home);
    const ws = openWorkspace({
      db: ":memory:",
      cwd: home,
      home,
      env: {},
      newId: (() => {
        let n = 0;
        return () => `01980000-0000-7000-8000-${String(++n).padStart(12, "0")}`;
      })(),
    });
    try {
      expect(typeof ws.deps.timer).toBe("function");
      const r = await ws.plane.guard(sam, { question: "release freeze", at: NOW });
      const timings = r.timings;
      if (timings === null) throw new Error("no timings");
      for (const v of Object.values(timings)) expect(v).toBeGreaterThanOrEqual(0);
      // No store, so no background adoption.
      expect(ws.adoption).toBeUndefined();
    } finally {
      ws.close();
    }
  });
});

describe("on the inspector's fixture workspace", () => {
  it("engram guard's question as sam: what a read returns sam, capped, and nothing of dana's or eve's own", async () => {
    const workload = JSON.parse(await readFile(join(INSPECTOR, "workload.json"), "utf8")) as {
      actors: Record<string, Actor>;
      steps: { op: string; as: string; at: string; item?: Record<string, unknown> }[];
    };
    const policyText = await readFile(join(INSPECTOR, "policy.yaml"), "utf8");
    const db = openSqlite(":memory:");
    migrate(db);
    let n = 0;
    const workspace = workspaceOf({
      db,
      adapter: createFakeAdapter(),
      policy: parsePolicy(policyText, "policy.yaml"),
      newId: () => `01940000-0000-7000-8000-1${String(++n).padStart(11, "0")}`,
    });
    for (const step of workload.steps) {
      if (step.op !== "write" || step.item === undefined) continue;
      const actor = workload.actors[step.as] as Actor;
      await workspace.plane.write(
        actor,
        {
          class: "semantic",
          owner: actor.id,
          provenance: {
            kind: "user",
            ref: "fixture/inspector",
            hash: `sha256:${"0".repeat(64)}`,
            actor: actor.id,
          },
          confidence: 0.9,
          valid_to: null,
          ttl: null,
          grants: [],
          version: 1,
          lineage: [],
          status: "active",
          store_ref: null,
          schema_version: 1,
          ...step.item,
        } as unknown as MemoryItem,
        step.at,
      );
    }
    for (const question of ["when is the release freeze?", "freeze"]) {
      const read = await workspace.plane.read(sam, { text: question, at: NOW });
      const guard = await workspace.plane.guard(sam, { question, k: 1, at: NOW });
      expect(guard.items, question).toEqual(read.items.slice(0, 1));
      expect(guard.explanations, question).toEqual(read.explanations.slice(0, 1));
      const scopes = new Set(read.items.map((i) => i.scope));
      expect([...scopes].every((s) => s === "team:core" || s === "person:sam")).toBe(true);
    }
    // The card's own question finds nothing: the guard matches as Plane.read
    // does, every word a substring of the content ("freeze?" is in no item),
    // until card GV5's stated word match (plan section 5). One word finds
    // the team's note on the freeze (eve's, not a member's, was denied).
    const asked = await workspace.plane.guard(sam, {
      question: "when is the release freeze?",
      at: NOW,
    });
    expect(asked.items).toEqual([]);
    const freeze = await workspace.plane.guard(sam, { question: "freeze", at: NOW });
    expect(freeze.items.map((i) => i.content)).toEqual(["The release freeze starts on Friday."]);
  });
});

// `engram guard <question>` (card GV1, over POST /guard): one client call,
// the first k of what `engram read` returns for the same words through the
// same pipeline at the same time, each explained, and the id of the one read
// event recorded; no sweep and no adoption run first. Under --retrieval store
// (card GV67; the text index is the default, default-retrieval.test.ts) the
// guard ranks as a read over the same workspace does: by the store's search
// with a store named, by the plane's own match without one, so a guard with
// no store may order differently from `engram read --store` (card GV1's
// follow-up), and the tests that compare the two ask it so. A
// deadline is refused, exit 2, naming the card that builds it; a purpose
// the policy does not list is refused, exit 1 (card GV10).

import { readFileSync, writeFileSync } from "node:fs";
import { cp } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  createPlane,
  loadPreset,
  type MemoryItem,
  migrate,
  openSqlite,
  parsePolicy,
  readGuard,
} from "@engram/core";
import { answerFields } from "@engram/mcp";
import { createKey, type Listening, listen, openWorkspace } from "@engram/server";
import { describe, expect, it } from "vitest";
import type { Fetch } from "../src/connect.ts";
import { cli, FIXTURE, logEvents, NOW, readArgs, tempDir, testId, VALID_FROM } from "./helpers.ts";

/** A log holding the Claude Code memory fixture, adopted by dana's read. */
async function adopted() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const r = await cli(readArgs(db, undefined, "release"));
  expect(r.code, r.err).toBe(0);
  return { db };
}

function counting() {
  const paths: string[] = [];
  const transport =
    (next: Fetch): Fetch =>
    async (request) => {
      paths.push(`${request.method} ${new URL(request.url).pathname}`);
      return next(request);
    };
  return { paths, transport };
}

const guardArgs = (db: string, ...more: string[]) => [
  "guard",
  ...more,
  "--owner",
  "dana",
  "--db",
  db,
];

/** A guard's or a read's explanations, as --json prints them. */
type Explained = { item_id: string; score: { total: number; components: Record<string, number> } };

/**
 * The adopted log served with no store under --retrieval store, its clock
 * fixed at `at` (card GV1's follow-up): `engram read` and `engram guard` over --server then run the one
 * pipeline, the plane's own match, at one time. `engram read` in process
 * needs a store folder (--root), whose search would rank instead.
 */
async function servedWithoutStore(db: string, at: string) {
  let n = 0;
  const workspace = openWorkspace({
    db,
    cwd: dirname(db),
    home: dirname(db),
    env: {},
    retrieval: "store",
    newId: () => testId(900_000 + ++n),
  });
  workspace.open();
  const server: Listening = await listen(workspace, {
    port: 0,
    now: () => at,
    auth: { insecureLoopback: true },
  });
  return {
    url: server.url,
    close: async () => {
      await server.close();
      workspace.close();
    },
  };
}

describe("engram guard", () => {
  it("answers the first k of what engram read answers through the same pipeline at the same time, in one call to POST /guard, with one read event", async () => {
    const { db } = await adopted();
    const at = new Date().toISOString();
    const served = await servedWithoutStore(db, at);
    try {
      const read = await cli(["read", "the", "--owner", "dana", "--server", served.url, "--json"]);
      expect(read.code, read.err).toBe(0);
      const rows = (
        JSON.parse(read.out) as {
          store: unknown;
          items: { item: { id: string }; explanation: Explained }[];
        }
      ).items;
      expect(rows.length).toBeGreaterThan(2);
      // The case the tie-break decides: items tied on their total, whatever their ids.
      const totals = rows.map((r) => r.explanation.score.total);
      expect(new Set(totals).size).toBeLessThan(totals.length);
      for (const k of [1, 3]) {
        const before = logEvents(db).length;
        const c = counting();
        const g = await cli(
          ["guard", "the", "--k", String(k), "--owner", "dana", "--server", served.url, "--json"],
          { transport: c.transport },
        );
        expect(g.err).toBe("");
        expect(g.code).toBe(0);
        expect(c.paths).toEqual(["POST /api/v1/guard"]);
        const answer = JSON.parse(g.out) as {
          question: string;
          items: { id: string }[];
          explanations: Explained[];
          decision_id: string;
          complete: boolean;
          adoption: unknown;
        };
        expect(answer.question).toBe("the");
        expect(
          answer.items.map((i) => i.id),
          `k ${k}`,
        ).toEqual(rows.slice(0, k).map((r) => r.item.id));
        expect(answer.explanations, `k ${k}`).toEqual(rows.slice(0, k).map((r) => r.explanation));
        expect(answer.complete).toBe(true);
        // Fix pass, finding 1: no stage timing reaches the asker.
        expect(answer).not.toHaveProperty("timings");
        expect(g.out).not.toContain('"timings"');
        // A server with no store runs no background adoption.
        expect(answer.adoption).toBeNull();
        expect(answer).not.toHaveProperty("event");
        const appended = logEvents(db).slice(before);
        expect(appended.map((e) => [e.op, e.id])).toEqual([["read", answer.decision_id]]);
        expect(readGuard(appended[0] as (typeof appended)[number])).toEqual({
          cut: { k, of: rows.length },
        });
      }
    } finally {
      await served.close();
    }
  });

  it("follow-up: ranks as a read over the same workspace does, by the store's search with a store named and by the plane's own match without, so a guard with no store may order differently from engram read --store", async () => {
    const { db } = await adopted();
    // A read through the files store takes its relevance from the store's own search order.
    const read = await cli(readArgs(db, undefined, "the", "--json"));
    expect(read.code, read.err).toBe(0);
    const viaStore = (JSON.parse(read.out) as { items: { explanation: Explained }[] }).items.map(
      (r) => r.explanation,
    );
    expect(viaStore.length).toBeGreaterThan(2);
    const storeRelevance = viaStore.map((e) => e.score.components.relevance);
    expect(new Set(storeRelevance).size).toBe(storeRelevance.length);
    const ids = (es: Explained[]) => es.map((e) => e.item_id);
    // With no store named, the plane's own match: each item holds "the", so
    // each has relevance 1, whatever the store's search says, and ties fall
    // to the item id; the ids are random, so this order is not the store's
    // except by chance. Never compare the two orders.
    const bare = await cli(guardArgs(db, "the", "--k", "100", "--json", "--retrieval", "store"));
    expect(bare.code, bare.err).toBe(0);
    const guarded = (JSON.parse(bare.out) as { explanations: Explained[] }).explanations;
    expect(new Set(ids(guarded))).toEqual(new Set(ids(viaStore)));
    for (const e of guarded) expect(e.score.components.relevance, e.item_id).toBe(1);
    const byPlane = [...guarded].sort(
      (a, b) =>
        b.score.total - a.score.total ||
        (a.item_id < b.item_id ? -1 : a.item_id > b.item_id ? 1 : 0),
    );
    expect(ids(guarded)).toEqual(ids(byPlane));
    // With the same store folder named, the guard ranks as that read did, by
    // the store's search (still adopting nothing on its way).
    const before = logEvents(db).length;
    const withStore = await cli([
      ...guardArgs(db, "the", "--k", "100", "--json", "--retrieval", "store"),
      ...["--store", "files", "--root", FIXTURE, "--import-valid-from", VALID_FROM],
    ]);
    expect(withStore.code, withStore.err).toBe(0);
    const searched = (JSON.parse(withStore.out) as { explanations: Explained[] }).explanations;
    expect(ids(searched)).toEqual(ids(viaStore));
    expect(searched.map((e) => e.score.components.relevance)).toEqual(storeRelevance);
    expect(
      logEvents(db)
        .slice(before)
        .map((e) => e.op),
    ).toEqual(["read"]);
  });

  it("card GV40: --candidate passes a retriever's ids in its order; the guard returns those the actor may read, in that order", async () => {
    const { db } = await adopted();
    const all = await cli(guardArgs(db, "the", "--k", "100", "--json", "--retrieval", "store"));
    expect(all.code, all.err).toBe(0);
    const ids = (JSON.parse(all.out) as { items: { id: string }[] }).items.map((i) => i.id);
    expect(ids.length).toBeGreaterThan(2);
    const [first, second] = ids as [string, string];
    const unknown = testId(987_654);
    const before = logEvents(db).length;
    const g = await cli(
      guardArgs(
        db,
        "what",
        "should",
        "I",
        "know",
        "--candidate",
        second,
        "--candidate",
        unknown,
        "--candidate",
        first,
        "--json",
      ),
    );
    expect(g.code, g.err).toBe(0);
    const answer = JSON.parse(g.out) as { items: { id: string }[]; explanations: Explained[] };
    expect(answer.items.map((i) => i.id)).toEqual([second, first]);
    expect(answer.explanations.map((e) => e.score.components)).toEqual([
      { relevance: 1 },
      { relevance: 0.5 },
    ]);
    // Another actor, who reads none of dana's person scope, is told nothing of them.
    const eve = await cli([
      "guard",
      "anything",
      "--candidate",
      first,
      "--owner",
      "eve",
      "--db",
      db,
      "--json",
    ]);
    expect(eve.code, eve.err).toBe(0);
    expect((JSON.parse(eve.out) as { items: unknown[] }).items).toEqual([]);
    const appended = logEvents(db).slice(before);
    expect(readGuard(appended[0] as (typeof appended)[number])).toEqual({
      cut: null,
      candidates: { proposed: 3, admitted: 2 },
    });
    // More than 200 is a usage error, exit 2, before any call.
    const many = Array.from({ length: 201 }, (_, n) => ["--candidate", testId(500_000 + n)]).flat();
    const refused = await cli(guardArgs(db, "x", ...many));
    expect(refused.code).toBe(2);
    expect(refused.err).toContain("at most 200");
  });

  it("prints the context, its adoption and the explain command that finds it; no timing", async () => {
    const { db } = await adopted();
    const g = await cli(guardArgs(db, "release", "freeze"));
    expect(g.code, g.err).toBe(0);
    const lines = g.out.split("\n");
    expect(lines[0]).toMatch(
      /^guard \S+ as person:dana \(person\) under preset\.medium v\d+, rule preset\.medium\/read\/person$/,
    );
    expect(lines[1]).toBe("1 item returned, 0 filtered");
    expect(g.out).not.toContain("timings");
    expect(lines[2]).toBe(
      "store adoption: none runs here; engram read adopts a store folder at once",
    );
    expect(g.out).toContain("Lantern release freezes merges");
    expect(g.out).toMatch(/engram explain \S+ --db /);
  });

  it("fix pass, finding 1: --timings prints the stage times in process, said to be this machine's own, and is refused with a server", async () => {
    const { db } = await adopted();
    const before = logEvents(db).length;
    const g = await cli(guardArgs(db, "release", "freeze", "--timings"));
    expect(g.code, g.err).toBe(0);
    expect(g.out).toMatch(
      /\ntimings on this machine \(in process; never in a served answer\): resolve \S+ ms, fetch \S+ ms, filter \S+ ms, rank \S+ ms, record \S+ ms \(\S+ ms in all\)\n/,
    );
    expect(g.out).toContain("Lantern release freezes merges");
    // Still one guard, one read event.
    expect(
      logEvents(db)
        .slice(before)
        .map((e) => e.op),
    ).toEqual(["read"]);
    const json = await cli(guardArgs(db, "release", "--timings", "--json"));
    expect(Object.keys((JSON.parse(json.out) as { timings: object }).timings)).toEqual([
      "resolve",
      "fetch",
      "filter",
      "rank",
      "record",
    ]);
    const served = await cli(["guard", "release", "--timings", "--server", "http://127.0.0.1:1"]);
    expect(served.code).toBe(2);
    expect(served.err).toContain("--timings");
  });

  it("adopts nothing, even with a store folder named", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const g = await cli([
      "guard",
      "release",
      ...["--store", "files", "--root", join(dir, "nowhere"), "--owner", "dana"],
      ...["--import-valid-from", VALID_FROM, "--db", db],
    ]);
    expect(g.code, g.err).toBe(0);
    expect(g.out.split("\n")[1]).toBe("0 items returned, 0 filtered");
    expect(logEvents(db).map((e) => e.op)).toEqual(["read"]);
  });

  it("refuses a missing question, a bad k and a deadline that is not a time, exit 2, and a purpose the policy does not list, exit 1", async () => {
    const { db } = await adopted();
    const missing = await cli(guardArgs(db));
    expect(missing.code).toBe(2);
    expect(missing.err).toContain("give the question");
    for (const k of ["0", "101", "1.5", "ten"]) {
      const bad = await cli(guardArgs(db, "release", "--k", k));
      expect(bad.code, k).toBe(2);
      expect(bad.err, k).toContain(`--k ${k}`);
    }
    for (const d of ["60001", "soon", "1e3"]) {
      const bad = await cli(guardArgs(db, "release", "--deadline-ms", d));
      expect(bad.code, d).toBe(2);
      expect(bad.err, d).toContain(`--deadline-ms ${d} is not a number of milliseconds`);
    }
    // A negative one is no option argument at all: refused before it is read.
    expect((await cli(guardArgs(db, "release", "--deadline-ms=-1"))).code).toBe(2);
    const purpose = await cli(guardArgs(db, "release", "--purpose", "audit"));
    expect(purpose.code).toBe(1);
    expect(purpose.err).toContain("lists no purposes");
  });

  // Card GV10's demonstration (its fix pass): a workspace under a policy
  // that sets clearance, three notes of omar's in team:platform (a sensitive
  // pay note, a normal health note and a plain one), and pat, of
  // team:payroll, asking for payroll: the pay note and not the health note,
  // by engram guard and engram read alike; without the purpose, neither.
  it("card GV10's demonstration: pat's guard and read for payroll return the pay note and never the health note", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const policyFile = join(dir, "clearance.json");
    writeFileSync(
      policyFile,
      JSON.stringify({
        ...loadPreset("medium"),
        id: "demo.payroll",
        purposes: { list: ["payroll"] },
        sensitivity: {
          categories: ["general", "pay", "health"],
          clearance: [
            { reader: "person", reach: { general: "private" } },
            { member: "team:payroll", purpose: "payroll", reach: { pay: "sensitive" } },
          ],
        },
      }),
    );
    let n = 0;

    const omar = {
      id: "person:omar",
      level: "person" as const,
      memberships: ["person:omar", "team:platform"],
      source: "user" as const,
    };
    const note = (k: number, content: string, label: Record<string, string>) =>
      ({
        id: testId(810_000 + k),
        class: "semantic",
        scope: "team:platform",
        owner: omar.id,
        content,
        provenance: { kind: "user", ref: "demo", hash: `sha256:${"0".repeat(64)}`, actor: omar.id },
        confidence: 0.9,
        valid_from: VALID_FROM,
        valid_to: null,
        ttl: null,
        grants: [],
        version: 1,
        lineage: [],
        status: "active",
        store_ref: null,
        schema_version: Object.keys(label).length > 0 ? 2 : 1,
        ...label,
      }) as unknown as MemoryItem;
    const pay = note(1, "The payroll run closes on the 25th.", {
      sensitivity: "sensitive",
      category: "pay",
    });
    const health = note(2, "The payroll lead is on sick leave this week.", {
      sensitivity: "normal",
      category: "health",
    });
    const plain = note(3, "The payroll channel is #payroll.", {});
    // Written through a plane over the fake store (engram write has no label
    // flags), then served from the log with no store.
    const raw = openSqlite(db);
    migrate(raw);
    const writer = createPlane({
      db: raw,
      adapter: createFakeAdapter(),
      policy: parsePolicy(readFileSync(policyFile, "utf8"), "demo.payroll"),
      newId: () => testId(820_000 + ++n),
    });
    for (const it of [pay, health, plain]) {
      const w = await writer.write(omar, it, NOW);
      expect(w.event.decision, w.event.reason).toBe("allow");
    }
    raw.close();
    const workspace = openWorkspace({
      db,
      policy: policyFile,
      cwd: dir,
      home: dir,
      env: {},
      newId: () => testId(800_000 + ++n),
    });
    workspace.open();
    const server: Listening = await listen(workspace, {
      port: 0,
      now: () => NOW,
      auth: { insecureLoopback: true },
    });
    const pat = ["--as", "person:pat", "--member", "person:pat", "--member", "team:platform"];
    const payrollPat = [...pat, "--member", "team:payroll"];
    try {
      const ids = (out: string, key: "items") =>
        (JSON.parse(out) as Record<typeof key, ({ id: string } | { item: { id: string } })[]>)[
          key
        ].map((i) => ("id" in i ? i.id : i.item.id));
      const g = await cli([
        "guard",
        "payroll",
        ...payrollPat,
        "--purpose",
        "payroll",
        "--server",
        server.url,
        "--json",
      ]);
      expect(g.code, g.err).toBe(0);
      expect(ids(g.out, "items")).toContain(pay.id);
      expect(ids(g.out, "items")).not.toContain(health.id);
      const r = await cli([
        "read",
        "payroll",
        ...payrollPat,
        "--purpose",
        "payroll",
        "--server",
        server.url,
        "--json",
      ]);
      expect(r.code, r.err).toBe(0);
      expect(ids(r.out, "items")).toContain(pay.id);
      expect(ids(r.out, "items")).not.toContain(health.id);
      // The same reader without the purpose reaches neither labelled note;
      // a reader outside team:payroll reaches no pay note for payroll.
      const without = await cli([
        "guard",
        "payroll",
        ...payrollPat,
        "--server",
        server.url,
        "--json",
      ]);
      expect(without.code, without.err).toBe(0);
      expect(ids(without.out, "items")).toEqual([plain.id]);
      const outsider = await cli([
        "guard",
        "payroll",
        ...pat,
        "--purpose",
        "payroll",
        "--server",
        server.url,
        "--json",
      ]);
      expect(outsider.code, outsider.err).toBe(0);
      expect(ids(outsider.out, "items")).not.toContain(pay.id);
      // Why not (card GV10's review): explain --absent takes the purpose as
      // memory_why_not and the route do. For payroll the pay note is answered
      // for; without a purpose it is above the reader's clearance, refused as
      // an unknown id; an unlisted purpose is refused, exit 1.
      const why = (...extra: string[]) =>
        cli([
          "explain",
          "--absent",
          pay.id,
          "payroll",
          ...payrollPat,
          ...extra,
          "--server",
          server.url,
          "--json",
        ]);
      const cleared = await why("--purpose", "payroll");
      expect(cleared.code, cleared.err).toBe(0);
      expect(JSON.parse(cleared.out)).toMatchObject({ answered: true });
      const uncleared = await why();
      expect(uncleared.code).toBe(1);
      expect(JSON.parse(uncleared.out)).toMatchObject({ answered: false });
      const unlisted = await why("--purpose", "marketing");
      expect(unlisted.code).toBe(1);
    } finally {
      await server.close();
      workspace.close();
    }
  });
});

/**
 * Card GV34's demonstration: `engram guard "the reorg date?" --as person:sam
 * --audience person:ana,person:li` in process on a fixture workspace, no
 * model, no network. sam holds a note of his own on the reorg and reads the
 * team's; ana and li, held in the --audience-keys file as members of
 * team:platform, read only the team's. The audience narrows the answer to
 * the team's note; an id the file does not hold refuses the guard, exit 1,
 * in the same words whichever id it was, recording nothing.
 */
describe("engram guard --audience (card GV34)", () => {
  const member = (id: string) => ({
    id,
    level: "person" as const,
    memberships: [id, "team:platform"],
    source: "user" as const,
  });
  async function demo() {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const keys = join(dir, "audience-keys.json");
    const now = new Date().toISOString();
    for (const id of ["person:ana", "person:li"])
      createKey(keys, { actor: member(id), expires: "2027-12-01T00:00:00Z", now });
    const sam = member("person:sam");
    const note = (k: number, scope: string, content: string) =>
      ({
        id: testId(830_000 + k),
        class: "semantic",
        scope,
        owner: sam.id,
        content,
        provenance: { kind: "user", ref: "demo", hash: `sha256:${"0".repeat(64)}`, actor: sam.id },
        confidence: 0.9,
        valid_from: VALID_FROM,
        valid_to: null,
        ttl: null,
        grants: [],
        version: 1,
        lineage: [],
        status: "active",
        store_ref: null,
        schema_version: 1,
      }) as unknown as MemoryItem;
    const team = note(1, "team:platform", "The reorg date is the first of March.");
    const own = note(2, "person:sam", "My guess: the reorg date slips to April.");
    const raw = openSqlite(db);
    migrate(raw);
    let n = 0;
    const writer = createPlane({
      db: raw,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      newId: () => testId(840_000 + ++n),
    });
    for (const it of [team, own]) {
      const w = await writer.write(sam, it, NOW);
      expect(w.event.decision, w.event.reason).toBe("allow");
    }
    raw.close();
    const asSam = ["--as", "person:sam", "--member", "person:sam", "--member", "team:platform"];
    const guard = (...more: string[]) =>
      cli(["guard", "the reorg date?", ...asSam, "--db", db, "--audience-keys", keys, ...more]);
    return { db, keys, team, own, guard, asSam };
  }
  const ids = (out: string) =>
    (JSON.parse(out) as { items: { id: string }[] }).items.map((i) => i.id);

  it("narrows sam's answer to what ana and li may read too, and says so", async () => {
    const d = await demo();
    const alone = await d.guard("--json");
    expect(alone.code, alone.err).toBe(0);
    expect(ids(alone.out).sort()).toEqual([d.team.id, d.own.id].sort());
    const heard = await d.guard("--audience", "person:ana,person:li", "--json");
    expect(heard.code, heard.err).toBe(0);
    expect(ids(heard.out)).toEqual([d.team.id]);
    // Repeated flags, and blanks around an id, are the same audience.
    const repeated = await d.guard(
      "--audience",
      "person:ana",
      "--audience",
      " person:li ",
      "--json",
    );
    expect(ids(repeated.out)).toEqual([d.team.id]);
    const text = await d.guard("--audience", "person:ana,person:li");
    expect(text.code, text.err).toBe(0);
    expect(text.out).toContain("audience: 2 other people will see or hear this");
    expect(text.out).not.toContain("person:ana");
    // The read event records the audience's size and digest, never an id.
    const last = logEvents(d.db).at(-1) as { reason: string };
    expect(last.reason).toMatch(/; audience 2 (sha256|hmac-sha256):\S+$/);
    expect(last.reason).not.toContain("person:li");
  });

  it("refuses an --audience that leaves a name empty, exit 2, recording nothing: it never answers as if none were named", async () => {
    const d = await demo();
    const before = logEvents(d.db).length;
    // An unset shell variable alone, only commas, and one beside a name.
    for (const given of [
      [""],
      [" "],
      [","],
      ["person:ana,"],
      ["person:ana,,person:li"],
      ["person:ana", ""],
    ]) {
      const r = await d.guard(...given.flatMap((v) => ["--audience", v]));
      expect(r.code, JSON.stringify(given)).toBe(2);
      expect(r.err).toContain("--audience");
      expect(r.err).toContain("empty");
      expect(r.out).toBe("");
    }
    expect(logEvents(d.db).length).toBe(before);
    // The limit is on distinct ids: a thousand and one mentions of one person are one.
    const same = await d.guard("--audience", Array(1001).fill("person:ana").join(","), "--json");
    expect(same.code, same.err).toBe(0);
    expect(ids(same.out)).toEqual([d.team.id]);
  });

  it("refuses an id the key file does not hold, exit 1, alike whichever, and --audience-keys over --server, exit 2", async () => {
    const d = await demo();
    const before = logEvents(d.db).length;
    const a = await d.guard("--audience", "person:nobody");
    const b = await d.guard("--audience", "person:ana,person:zed");
    for (const r of [a, b]) {
      expect(r.code).toBe(1);
      expect(r.err).toContain("the audience names an actor this server holds no credential for");
    }
    expect(a.err).not.toContain("nobody");
    expect(b.err).not.toContain("zed");
    expect(logEvents(d.db).length).toBe(before);
    const served = await cli([
      "guard",
      "the reorg date?",
      ...d.asSam,
      "--audience-keys",
      d.keys,
      "--server",
      "http://127.0.0.1:1",
    ]);
    expect(served.code).toBe(2);
    expect(served.err).toContain("--audience-keys");
  });
});

/** Card GV7: the deadline through the CLI. */
describe("engram guard --deadline-ms (card GV7)", () => {
  it("in time answers in full; a deadline of 0 prints that nothing was decided or recorded, exit 0", async () => {
    const { db } = await adopted();
    const full = await cli(guardArgs(db, "release", "--deadline-ms", "2000"));
    expect(full.code, full.err).toBe(0);
    expect(full.out).not.toContain("cut short");
    const before = logEvents(db).length;
    const none = await cli(guardArgs(db, "release", "--deadline-ms", "0", "--json"));
    expect(none.code, none.err).toBe(0);
    expect(JSON.parse(none.out)).toMatchObject({
      decision_id: null,
      policy_id: "engram/guard/deadline",
      complete: false,
      cut: { rule: "engram/guard/deadline", stage: "lock" },
    });
    const text = await cli(guardArgs(db, "release", "--deadline-ms", "0"));
    expect(text.out).toContain("nothing decided, rule engram/guard/deadline");
    expect(text.out).toContain("the deadline of 0 ms passed before the log's lock was taken");
    expect(logEvents(db).length).toBe(before);
  });
});

/** Card GV21: a guard whose database connection was lost, in the CLI's words. */
describe("engram guard when the log's database connection is lost (card GV21)", () => {
  it("prints the rule and that nothing was released, naming no deadline", async () => {
    const { db } = await adopted();
    const lost = JSON.stringify({
      items: [],
      explanations: [],
      filtered: 0,
      decision_id: null,
      policy_id: "engram/guard/connection-lost",
      complete: false,
      cut: { rule: "engram/guard/connection-lost", stage: "lock", fetched: 0, ranked: 0 },
      adoption: null,
      policy: "medium v1",
    });
    const r = await cli(guardArgs(db, "release"), {
      transport: () => async () =>
        new Response(lost, { headers: { "content-type": "application/json" } }),
    });
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain("nothing decided, rule engram/guard/connection-lost");
    expect(r.out).toContain(
      "the connection to the log's database was lost in the middle of the call",
    );
    expect(r.out).not.toContain("deadline");
  });
});

/** A free loopback port. */
const freePort = () =>
  new Promise<number>((done, fail) => {
    const probe = createServer();
    probe.once("error", fail);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => done(typeof address === "object" && address ? address.port : 0));
    });
  });

/** One JSON-RPC message of a streamable HTTP reply, JSON or a server-sent event. */
async function rpc(url: string, body: object, session?: string) {
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(session ? { "mcp-session-id": session } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  const data = text.includes("data:")
    ? (text.split("\n").find((l) => l.startsWith("data:")) ?? "").slice(5)
    : text;
  return {
    session: r.headers.get("mcp-session-id") ?? undefined,
    message: JSON.parse(data || "{}"),
  };
}

describe("engram mcp runs the background adoption (fix pass, finding 6)", () => {
  it("over --http: the session's store is adopted outside any request, and memory_guard says how old the adoption is, in words", async () => {
    const dir = await tempDir();
    const root = join(dir, "mem");
    await cp(FIXTURE, root, { recursive: true });
    const port = await freePort();
    const stop = new AbortController();
    const running = cli(
      [
        ...["mcp", "--http", String(port), "--insecure-loopback", "--as", "person:dana"],
        ...["--member", "person:dana", "--root", root, "--owner", "dana"],
        ...["--import-valid-from", VALID_FROM, "--db", join(dir, "engram.db")],
      ],
      { stop: stop.signal },
    );
    try {
      const url = `http://127.0.0.1:${port}/mcp`;
      let init: Awaited<ReturnType<typeof rpc>> | undefined;
      for (let i = 0; i < 200 && init === undefined; i++)
        init = await rpc(url, {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "t", version: "0" },
          },
        }).catch(async () => {
          await new Promise((wait) => setTimeout(wait, 50));
          return undefined;
        });
      const session = init?.session;
      expect(session).toBeDefined();
      await rpc(url, { jsonrpc: "2.0", method: "notifications/initialized" }, session).catch(
        () => undefined,
      );
      // No read has run: only the session's own loop can have adopted the folder.
      let answer:
        | { text: string; adoption: { interval_ms: number; age_ms: number | null } }
        | undefined;
      for (let i = 0; i < 100; i++) {
        const r = await rpc(
          url,
          {
            jsonrpc: "2.0",
            id: 10 + i,
            method: "tools/call",
            params: { name: "memory_guard", arguments: { question: "release freeze" } },
          },
          session,
        );
        const result = r.message.result as {
          content: { text: string }[];
          _meta?: unknown;
        };
        answer = {
          text: result.content[0]?.text ?? "",
          adoption: answerFields(result)?.adoption as {
            interval_ms: number;
            age_ms: number | null;
          },
        };
        if (answer.adoption.age_ms !== null) break;
        await new Promise((wait) => setTimeout(wait, 50));
      }
      expect(answer?.adoption.interval_ms).toBe(60_000);
      expect(answer?.adoption.age_ms).not.toBeNull();
      expect(answer?.text).toContain("Lantern release freezes merges");
      expect(answer?.text).toMatch(
        /engram: the store is adopted in the background every 60 s; the last pass finished \d+ s ago/,
      );
    } finally {
      stop.abort();
      await running;
    }
  });
});

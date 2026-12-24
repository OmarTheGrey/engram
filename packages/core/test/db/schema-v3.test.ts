// Card GV32, pull request 1 (the schema change alone, AGENTS.md rule 5):
// schema version 3, an event naming the sha256 of the policy that decided it
// (`policy_sha256`), on every backend. A chained version 2 log, as migration
// 18 left it, opens, takes migration 19 and verifies before and after; every
// stored event and item reads back byte for byte as stored, parsed at the
// version it was written at (1, or 2 where its item holds a label), with no
// `policy_sha256` key. A new event round-trips the field, at version 3 and
// only then; the field is a hashed part of the chain, so an edit of it is
// detected; an offboarding's redaction and a shredding log's seal keep it.
// Migration 19 adds no column and rewrites no body: it creates the side table
// `governance_heads`, where card GV32b's behaviour keeps the last policy and
// membership state it recorded. Nothing in this pull request writes a
// `policy_sha256` or a governance head: no behaviour changes.
//
// The version 2 log is checked against what the code before the card wrote:
// schema-v2-log.golden.json was recorded at 2cde45918 (post-dogfood before
// card GV32) by the same seeded operations, with a checkpoint signed under the
// fixed test key and kept outside the log. This code makes the same log on
// each backend, which must equal the golden row for row and byte for byte
// (bodies, chain entries, head and salts), then has migration 19 taken back
// (its table dropped, its row deleted), so the log is the one that code left;
// the golden checkpoint, signed by that code, makes `log verify` OK before and
// after migration 19.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { MIGRATIONS, migrate } from "../../src/db/migrate.ts";
import { allEvents, appendEvent } from "../../src/events.ts";
import { keepChain } from "../../src/log/chain.ts";
import { verifyProjection } from "../../src/log/projection-verify.ts";
import { type StoredCheckpoint, verifyChain, writeCheckpoint } from "../../src/log/verify.ts";
import { createPlane, offboard } from "../../src/plane.ts";
import { MemoryEvent, MemoryItem, type Policy } from "../../src/schema.ts";
import { TABLES_NOT_PERSON_KEYED } from "../../src/side-tables.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../helpers/chain.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";
import { forEachBackend } from "./backends.ts";

/** The version 2 log as the code before card GV32 left it (see the header). */
const GOLDEN = JSON.parse(
  readFileSync(new URL("./schema-v2-log.golden.json", import.meta.url), "utf8"),
) as {
  events: Record<string, string | null>[];
  items: Record<string, string | null>[];
  chain: Record<string, string | null>[];
  head: Record<string, string | null>[];
  salts: Record<string, string | null>[];
  held: StoredCheckpoint;
};

const OMAR: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:platform"],
  source: "user",
};
const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const LATER = "2026-10-26T12:00:00Z";
/** A policy's sha256 as receipts and audit reports write it: bare lowercase hex. */
const SHA = "0f3c9e2a7b5d4e6f8a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f6071";
const OTHER_SHA = "1".repeat(64);

/** The migration that creates the governance heads' side table. */
const GOVERNANCE_MIGRATION = 19;

function planeOn(db: Db, seed: number) {
  let n = 0;
  return createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: testPolicy(),
    newId: () => id(seed + ++n),
  });
}

/** Takes migration 19 back, so the log is as migration 18 left it. */
function asBeforeMigration19(db: Db): void {
  db.exec("DROP TABLE governance_heads");
  db.prepare("DELETE FROM schema_migrations WHERE id = ?").run(GOVERNANCE_MIGRATION);
}

/** Rows as the golden holds them: every column as text, null kept. */
const rows = (db: Db, sql: string) =>
  db
    .prepare(sql)
    .all()
    .map((r) =>
      Object.fromEntries(
        Object.entries(r).map(([k, v]) => [k, v === null || v === undefined ? null : String(v)]),
      ),
    );

/** The log's rows the golden pins. */
const dump = (db: Db) => ({
  events: rows(db, "SELECT seq, body FROM events ORDER BY seq"),
  items: rows(db, "SELECT id, body FROM items ORDER BY id"),
  chain: rows(db, "SELECT pos, kind, seq, data, hash FROM chain ORDER BY pos"),
  head: rows(db, "SELECT size, hash, seq FROM chain_head"),
  salts: rows(db, "SELECT seq, salt FROM chain_salts ORDER BY seq"),
});

const signer = fixedSigner();
const signed = (db: Db, held: StoredCheckpoint) =>
  verifyChain(db, { verify: ed25519Check, pin: signer.publicKey, held: [held] });

const storedBody = (db: Db, seq: number) =>
  String(db.prepare("SELECT body FROM events WHERE seq = ?").get(seq)?.body ?? "");

const tableExists = (db: Db, name: string) =>
  Number(
    (db.dialect === "postgres"
      ? db
          .prepare(
            "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = ? AND table_schema = current_schema()",
          )
          .get(name)
      : db
          .prepare("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?")
          .get(name)
    )?.n,
  ) === 1;

/**
 * A version 2 log with a chain: an unlabelled write, a labelled write with a
 * grant, a new version of it, a read and a retirement. The same operations,
 * ids and salts as the golden's recorder at 2cde45918.
 */
async function versionTwoLog(db: Db) {
  migrate(db);
  keepChain(db, seededKeeper(19));
  const plane = planeOn(db, 1_900_000);
  const plain = item(1);
  expect((await plane.write(OMAR, plain, AT)).event.decision).toBe("allow");
  const labelled = item(2, {
    schema_version: 2,
    sensitivity: "private",
    category: "plans",
    grants: [
      { to: "person:dana", class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" },
    ],
  } as Partial<MemoryItem>);
  expect((await plane.write(OMAR, labelled, AT)).event.decision).toBe("allow");
  const revised = { ...labelled, version: 2, content: "fact number 2, revised" } as MemoryItem;
  expect((await plane.write(OMAR, revised, AT)).event.decision).toBe("allow");
  await plane.read(OMAR, { text: "fact", at: AT });
  expect((await plane.write(OMAR, { ...plain, status: "retired" }, AT)).event.decision).toBe(
    "allow",
  );
}

/** A gate event as card GV32b's governance acts will append one, naming `sha`. */
const gateEvent = (n: number, sha: string) => ({
  id: id(n),
  ts: AT,
  op: "gate" as const,
  item_id: null,
  actor: OMAR.id,
  scope_from: null,
  scope_to: null,
  decision: "allow" as const,
  reason: "a governance act, as a test appends it",
  policy_id: "engram/test/governance",
  policy_sha256: sha,
  schema_version: 1 as const,
});

forEachBackend((backend) => {
  test("a chained version 2 log takes migration 19, verifies OK before and after, and reads back byte for byte", async () => {
    const db = backend.open();
    await versionTwoLog(db);
    const ours = writeCheckpoint(db, LATER, signer);
    // The log this code makes is the one the code before the card made.
    expect(dump(db)).toEqual({
      events: GOLDEN.events,
      items: GOLDEN.items,
      chain: GOLDEN.chain,
      head: GOLDEN.head,
      salts: GOLDEN.salts,
    });
    expect(ours).toEqual(GOLDEN.held);
    asBeforeMigration19(db);
    expect(tableExists(db, "governance_heads")).toBe(false);

    // OK under the checkpoint the earlier code signed, kept outside the log.
    const before = signed(db, GOLDEN.held);
    expect(before.first_break).toBeNull();
    expect(before.verdict, JSON.stringify(before.checks)).toBe("OK");

    expect(migrate(db)).toEqual([GOVERNANCE_MIGRATION]);
    expect(tableExists(db, "governance_heads")).toBe(true);

    const after = signed(db, GOLDEN.held);
    expect(after.first_break).toBeNull();
    expect(after.verdict, JSON.stringify(after.checks)).toBe("OK");
    expect(after.counts).toEqual(before.counts);
    // No stored body is rewritten: the chain commits to the stored bodies.
    expect(dump(db)).toEqual({
      events: GOLDEN.events,
      items: GOLDEN.items,
      chain: GOLDEN.chain,
      head: GOLDEN.head,
      salts: GOLDEN.salts,
    });
    const versions = GOLDEN.events.map((r) => {
      const e = MemoryEvent.parse(JSON.parse(String(r.body)));
      expect("policy_sha256" in e).toBe(false);
      return [e.schema_version, e.item?.schema_version ?? null];
    });
    // Versions 1 and 2 as written: the labelled item's events at 2, the rest at 1.
    expect(versions).toEqual([
      [1, 1],
      [2, 2],
      [2, 2],
      [1, null],
      [1, 1],
    ]);
    for (const r of GOLDEN.items) MemoryItem.parse(JSON.parse(String(r.body)));
    // The new table is empty: nothing in this pull request writes it.
    expect(rows(db, "SELECT kind, subject FROM governance_heads")).toEqual([]);
    expect(verifyProjection(db).verdict).toBe("OK");
    db.close();
  });

  test("a record that names no policy's sha256 is written at the version that holds it, byte for byte as before", async () => {
    const db = backend.open();
    migrate(db);
    const plane = planeOn(db, 1_910_000);
    const plain = await plane.write(OMAR, item(3), AT);
    expect(plain.event.schema_version).toBe(1);
    expect(plain.event.item?.schema_version).toBe(1);
    const labelled = await plane.write(
      OMAR,
      item(4, { schema_version: 2, sensitivity: "private" } as Partial<MemoryItem>),
      AT,
    );
    expect(labelled.event.schema_version).toBe(2);
    expect(labelled.event.item?.schema_version).toBe(2);
    await plane.read(OMAR, { text: "fact", at: AT });
    for (const e of allEvents(db)) {
      expect(e.schema_version).toBeLessThan(3);
      const stored = storedBody(db, e.seq);
      expect(stored).not.toMatch(/policy_sha256/);
    }
    // The key order and fields of a version 1 event as the code before the card wrote it.
    expect(Object.keys(JSON.parse(storedBody(db, plain.event.seq)))).toEqual([
      "id",
      "seq",
      "ts",
      "op",
      "item_id",
      "actor",
      "scope_from",
      "scope_to",
      "decision",
      "reason",
      "policy_id",
      "item",
      "schema_version",
    ]);
    db.close();
  });

  test("an event naming its policy's sha256 is raised to version 3, round-trips the field and is chained", () => {
    const db = backend.open();
    migrate(db);
    keepChain(db, seededKeeper(20));
    // Given at version 1, as every caller writes today: raised to 3.
    const gate = appendEvent(db, gateEvent(1_920_001, SHA));
    expect(gate.schema_version).toBe(3);
    expect(gate.policy_sha256).toBe(SHA);
    // With a labelled item: the event at 3, its item at the 2 its label needs.
    const labelled = item(5, { sensitivity: "sensitive", category: "pay" } as Partial<MemoryItem>);
    const write = appendEvent(db, {
      id: id(1_920_002),
      ts: AT,
      op: "write",
      item_id: id(5),
      actor: OMAR.id,
      scope_from: null,
      scope_to: "team:platform",
      decision: "allow",
      reason: "a labelled write naming its policy",
      policy_id: "test/write/team",
      item: labelled,
      policy_sha256: SHA,
      schema_version: 1,
    });
    expect(write.schema_version).toBe(3);
    expect(write.item?.schema_version).toBe(2);
    // Stored with the field, read back with it.
    const stored = JSON.parse(storedBody(db, gate.seq));
    expect(stored.policy_sha256).toBe(SHA);
    expect(stored.schema_version).toBe(3);
    const back = allEvents(db);
    expect(back.map((e) => [e.schema_version, e.policy_sha256])).toEqual([
      [3, SHA],
      [3, SHA],
    ]);
    const clean = verifyChain(db);
    expect(clean.first_break, JSON.stringify(clean.first_break)).toBeNull();
    expect(verifyProjection(db).verdict).toBe("OK");
    db.close();
  });

  test("an edit of a stored policy_sha256 is detected by the chain: changed, removed or added", () => {
    const edits: ((body: Record<string, unknown>) => void)[] = [
      (b) => {
        b.policy_sha256 = OTHER_SHA;
      },
      (b) => {
        delete b.policy_sha256;
      },
    ];
    for (const edit of edits) {
      const db = backend.open();
      migrate(db);
      keepChain(db, seededKeeper(21));
      const e = appendEvent(db, gateEvent(1_930_001, SHA));
      expect(verifyChain(db).first_break).toBeNull();
      const body = JSON.parse(storedBody(db, e.seq));
      edit(body);
      db.prepare("UPDATE events SET body = ? WHERE seq = ?").run(JSON.stringify(body), e.seq);
      expect(verifyChain(db).first_break, JSON.stringify(body)).not.toBeNull();
      db.close();
    }
    // A sha256 added to an event appended without one.
    const db = backend.open();
    migrate(db);
    keepChain(db, seededKeeper(22));
    const { policy_sha256: _sha, ...bare } = gateEvent(1_940_001, SHA);
    const e = appendEvent(db, bare);
    expect(e.schema_version).toBe(1);
    const body = JSON.parse(storedBody(db, e.seq));
    db.prepare("UPDATE events SET body = ? WHERE seq = ?").run(
      JSON.stringify({ ...body, policy_sha256: SHA, schema_version: 3 }),
      e.seq,
    );
    expect(verifyChain(db).first_break).not.toBeNull();
    db.close();
  });

  test("under shred an event's policy_sha256 is kept in clear beside its sealed content, and an offboarding's redaction keeps it", async () => {
    const db = backend.open();
    migrate(db);
    keepChain(db, seededKeeper(23));
    let n = 0;
    const deps = {
      db,
      adapter: createFakeAdapter(),
      policy: { ...testPolicy(), erasure: { mode: "shred" } } as Policy,
      newId: () => id(1_950_000 + ++n),
      keyProvider: fakeKeyProvider(),
    };
    const plane = createPlane(deps);
    const own = item(31, {
      scope: "person:dana",
      owner: "person:dana",
      content: "a note of dana's",
    });
    const first = await plane.write(DANA, own, AT);
    expect(first.event.decision).toBe("allow");
    const written = first.event.item as MemoryItem;
    // A new version naming its policy, appended as card GV32b's decisions will be.
    const named = appendEvent(db, {
      id: id(1_959_001),
      ts: AT,
      op: "write",
      item_id: own.id,
      actor: DANA.id,
      scope_from: null,
      scope_to: "person:dana",
      decision: "allow",
      reason: "a new version naming its policy",
      policy_id: "test/write/person",
      item: { ...written, version: 2, content: "a note of dana's, revised" } as MemoryItem,
      policy_sha256: SHA,
      schema_version: 1,
    });
    const sealed = storedBody(db, named.seq);
    expect(sealed).not.toMatch(/a note of dana's, revised/);
    expect(JSON.parse(sealed).policy_sha256).toBe(SHA);
    const opened = allEvents(db).find((e) => e.seq === named.seq);
    expect(opened?.item?.content).toBe("a note of dana's, revised");
    expect(opened?.policy_sha256).toBe(SHA);

    const report = await offboard(deps, DANA, { person: "person:dana", roles: [] }, LATER);
    expect(report.decision).toBe("allow");
    const redacted = JSON.parse(storedBody(db, named.seq));
    expect(redacted.policy_sha256).toBe(SHA);
    expect(redacted.schema_version).toBe(3);
    expect(JSON.stringify(redacted)).not.toMatch(/a note of dana's/);
    const clean = verifyChain(db);
    expect(clean.first_break, JSON.stringify(clean.first_break)).toBeNull();
    const held = writeCheckpoint(db, LATER, signer);
    expect(signed(db, held).verdict).toBe("OK");
    db.close();
  });

  test("migration 19 creates the governance heads' side table, keyed by kind and subject, the log's own", () => {
    const db = backend.open();
    migrate(db);
    expect(MIGRATIONS.find((m) => m.id === GOVERNANCE_MIGRATION)?.name).toMatch(/card GV32/);
    // The one after card GV18's migration 18; a later card's migration may follow it.
    expect(MIGRATIONS[MIGRATIONS.findIndex((m) => m.id === 18) + 1]?.id).toBe(GOVERNANCE_MIGRATION);
    const insert = db.prepare(
      "INSERT INTO governance_heads (kind, subject, digest, state, seq) VALUES (?, ?, ?, ?, ?)",
    );
    insert.run("policy", "", SHA, '{"id":"test","version":1}', 0);
    insert.run("membership", "person:omar", OTHER_SHA, '{"memberships":[]}', 1);
    expect(() => insert.run("policy", "", OTHER_SHA, "{}", 2)).toThrow();
    expect(rows(db, "SELECT kind, subject, digest FROM governance_heads ORDER BY kind")).toEqual([
      { kind: "membership", subject: "person:omar", digest: OTHER_SHA },
      { kind: "policy", subject: "", digest: SHA },
    ]);
    // Registered as the log's own table, with why no offboarding sweeps it.
    expect(TABLES_NOT_PERSON_KEYED.governance_heads).toMatch(/governance events/);
    db.close();
  });
});

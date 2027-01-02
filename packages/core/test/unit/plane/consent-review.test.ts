// Card TW40's review fix pass, through the real Plane over the fake store:
//
// - F8: an Incognito length is made into a window from the plane's own time,
//   never the caller's; a window that has already ended is refused.
// - F6: an agent's declaration (delegated) must end within
//   AGENT_DECLARATION_DAYS, or it is refused under engram/consent/agent-bound;
//   it is marked as the agent's, and one of every write is a notice in the
//   person's list until the person, acting as user, marks it seen (never the
//   agent).
// - F4: under erasure.mode shred the topic and carve-outs are sealed under the
//   person scope's data key; after the person's offboarding the words are in
//   no byte of a file-backed SQLite log (the file and its write-ahead log),
//   a withdrawn topic's included. Under redaction the deletion report names
//   what it cannot reach.
// - F10: every table a migration creates is in the register of person-keyed
//   side tables or exempt from it with a reason.
import { readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { afterAll, describe, expect, test } from "vitest";
import { tempFolder } from "../../../../../scripts/test/temp.ts";
import { isSealed } from "../../../src/crypto/sealed.ts";
import { MIGRATIONS, migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { offboard } from "../../../src/plane/offboard.ts";
import { type Actor, createPlane } from "../../../src/plane.ts";
import {
  AGENT_DECLARATION_DAYS,
  CONSENT_AGENT_BOUND_ID,
  CONSENT_ID,
  CONSENT_OWNER_ID,
  CONSENT_SEEN_ID,
} from "../../../src/policy/consent.ts";
import type { Policy } from "../../../src/schema.ts";
import { PERSON_TABLES, TABLES_NOT_PERSON_KEYED } from "../../../src/side-tables.ts";
import { fakeKeyProvider } from "../../fakes/key-provider.ts";
import { TWIN } from "./consent-workload.ts";
import { fresh, id, item } from "./helpers.ts";

const AT = "2026-11-10T09:00:00.000Z";
const LATER = "2026-11-10T10:00:00.000Z";
const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const agent: Actor = { ...dana, source: "model" };
const mine = (n: number, content: string) =>
  item(n, { scope: "person:dana", owner: "person:dana", content });

describe("F8: an Incognito length becomes a window from the plane's own time", () => {
  test("for 7200 seconds from the plane's `at`, and a write an hour later is refused", async () => {
    const { plane } = fresh(TWIN);
    const d = await plane.declareConsent(dana, { scope: "person:dana" }, AT, { forSeconds: 7200 });
    expect(d.opt_out).toMatchObject({ since: AT, until: "2026-11-10T11:00:00.000Z" });
    const w = await plane.write(dana, mine(1, "anything"), LATER);
    expect(w.event.policy_id).toBe(CONSENT_ID);
    expect((await plane.consent(dana, "person:dana", LATER)).declared[0]?.active).toBe(true);
  });

  test("a window that has already ended, or a length beside since or until, is refused before the log is touched", async () => {
    const { plane } = fresh(TWIN);
    const before = plane.events().length;
    await expect(
      plane.declareConsent(dana, { scope: "person:dana", until: "2026-11-10T08:00:00.000Z" }, AT),
    ).rejects.toThrow(/ended at/);
    await expect(
      plane.declareConsent(dana, { scope: "person:dana", until: LATER }, AT, { forSeconds: 600 }),
    ).rejects.toThrow(/not both/);
    expect(plane.events()).toHaveLength(before);
  });
});

describe("F6: an agent's declaration ends, is marked, and is seen by the person", () => {
  test("an agent's declaration with no end, or one past the bound, is refused under engram/consent/agent-bound", async () => {
    const { plane } = fresh(TWIN);
    const open = await plane.declareConsent(dana, { scope: "person:dana" }, AT, {
      delegated: true,
    });
    expect(open.event).toMatchObject({ decision: "deny", policy_id: CONSENT_AGENT_BOUND_ID });
    const far = await plane.declareConsent(
      dana,
      { scope: "person:dana", topic: "salary", until: "2027-01-01T00:00:00.000Z" },
      AT,
      { delegated: true },
    );
    expect(far.event.policy_id).toBe(CONSENT_AGENT_BOUND_ID);
    expect(far.event.reason).toContain(`${AGENT_DECLARATION_DAYS} days`);
    // The person declares an open-ended one.
    expect((await plane.declareConsent(dana, { scope: "person:dana" }, AT)).decision).toBe("allow");
  });

  test("an agent's Incognito of every write is a notice until the person marks it seen; the agent cannot", async () => {
    const { plane } = fresh(TWIN);
    const d = await plane.declareConsent(dana, { scope: "person:dana" }, AT, {
      delegated: true,
      forSeconds: 3600,
    });
    expect(d.decision, d.event.reason).toBe("allow");
    expect(d.opt_out?.agent).toBe(true);
    const topic = await plane.declareConsent(dana, { scope: "person:dana", topic: "salary" }, AT, {
      delegated: true,
      forSeconds: 3600,
    });
    let list = await plane.consent(dana, "person:dana", AT);
    expect(list.declared.map((o) => [o.agent, o.notice])).toEqual([
      [true, true],
      [true, false],
    ]);
    expect(list.notices).toBe(1);
    const byAgent = await plane.seeConsent(agent, d.opt_out?.id as string, AT);
    expect(byAgent.event).toMatchObject({ decision: "deny", policy_id: CONSENT_OWNER_ID });
    const seen = await plane.seeConsent(dana, d.opt_out?.id as string, LATER);
    expect(seen.event).toMatchObject({ decision: "allow", policy_id: CONSENT_SEEN_ID });
    list = await plane.consent(dana, "person:dana", LATER);
    expect(list.notices).toBe(0);
    expect(list.declared[0]?.seen_at).toBe(LATER);
    expect(topic.opt_out?.agent).toBe(true);
  });
});

const SHRED: Policy = { ...TWIN, erasure: { mode: "shred" } } as Policy;
const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

/** Every byte of a file-backed log: the database and its write-ahead log. */
const bytesOf = (file: string) =>
  [file, `${file}-wal`]
    .map((f) => {
      try {
        return readFileSync(f).toString("latin1");
      } catch {
        return "";
      }
    })
    .join("\n");

describe("F4: a declared opt-out's words are erased with the person", () => {
  test("under shred the words are sealed in the table, read back opened, and in no byte of the log after offboarding", async () => {
    const dir = tempFolder("engram-tw40-");
    dirs.push(dir);
    const file = join(dir, "engram.db");
    const db = openSqlite(file);
    migrate(db);
    let n = 0;
    const deps = {
      db,
      adapter: createFakeAdapter(),
      policy: SHRED,
      newId: () => id(900_000 + ++n),
      keyProvider: fakeKeyProvider(),
    };
    const plane = createPlane(deps);
    await plane.write(dana, mine(1, "Dana prefers mornings."), AT);
    const kept = await plane.declareConsent(
      dana,
      { scope: "person:dana", topic: "zebracornword", except_topics: ["okapiword"] },
      AT,
    );
    const gone = await plane.declareConsent(
      dana,
      { scope: "person:dana", topic: "quaggaword" },
      AT,
    );
    await plane.withdrawConsent(dana, gone.opt_out?.id as string, AT);
    const raw = db.prepare("SELECT topic, except_topics FROM consent_opt_outs").all();
    expect(raw.every((r) => isSealed(r.topic) && isSealed(r.except_topics))).toBe(true);
    expect((await plane.consent(dana, "person:dana", AT)).declared[0]).toMatchObject({
      id: kept.opt_out?.id,
      topic: "zebracornword",
      except_topics: ["okapiword"],
    });
    const covered = await plane.write(dana, mine(2, "The zebracornword plan."), AT);
    expect(covered.event.policy_id).toBe(CONSENT_ID);
    const report = await offboard(deps, dana, { person: "person:dana", roles: [] }, LATER);
    expect(report.erased.side_table_rows).toEqual({
      consent_opt_outs: 1,
      withholds: 0,
      voice_locks: 0,
      review_marks: 0,
    });
    db.close();
    const all = bytesOf(file);
    for (const word of ["zebracornword", "okapiword", "quaggaword"])
      expect(all).not.toContain(word);
  });

  test("under redaction the deletion report names the words it cannot reach until a reclaim", async () => {
    const env = fresh(TWIN);
    await env.plane.declareConsent(dana, { scope: "person:dana", topic: "salary" }, AT);
    const report = await offboard(env.deps, dana, { person: "person:dana", roles: [] }, LATER);
    expect(report.not_reached.join("\n")).toContain(
      "1 row of person-keyed side tables (consent_opt_outs) were deleted; under redaction their words",
    );
  });
});

describe("F10: every table a migration creates is registered or exempt", () => {
  test("each CREATE TABLE of every migration, on both backends, is a person-keyed table or exempt with a reason", () => {
    const created = new Set<string>();
    for (const m of MIGRATIONS)
      for (const sql of typeof m.up === "string" ? [m.up] : Object.values(m.up))
        for (const [, name] of sql.matchAll(/CREATE TABLE(?: IF NOT EXISTS)? (\w+)/g))
          created.add(name as string);
    // Card GV5: an FTS5 table (the text index) and the shadow tables FTS5
    // creates beside it, which hold its postings and settings.
    for (const m of MIGRATIONS)
      for (const sql of typeof m.up === "string" ? [m.up] : Object.values(m.up))
        for (const [, name, module] of sql.matchAll(/CREATE VIRTUAL TABLE (\w+) USING (\w+)/g)) {
          created.add(name as string);
          if (module === "fts5")
            for (const s of ["data", "idx", "docsize", "config"]) created.add(`${name}_${s}`);
        }
    const registered = new Set(PERSON_TABLES.map((t) => t.table));
    const exempt = new Set(Object.keys(TABLES_NOT_PERSON_KEYED));
    for (const table of created)
      expect(
        registered.has(table) || exempt.has(table),
        `${table} is neither registered nor exempt`,
      ).toBe(true);
    for (const t of [...registered, ...exempt])
      expect(created.has(t), `${t} is created by no migration`).toBe(true);
    for (const t of registered) expect(exempt.has(t), t).toBe(false);
    for (const reason of Object.values(TABLES_NOT_PERSON_KEYED))
      expect(reason.length).toBeGreaterThan(20);
  });
});

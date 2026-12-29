// Card GV59d6: an export reads the exporter's items and their events, and the
// subject access report the subject's own events, by their indexes, where both
// read the whole log. Over generated logs of several people's writes, grants,
// promotions, reads and an offboarding, under both erasure modes, what each
// answers is byte for byte what the whole log gives (bundleRows and
// subjectAccessReport over every item and event, as they were called before),
// and the rows an export reads do not grow with what other people did.
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import type { Db } from "../../src/db/db.ts";
import { migrate } from "../../src/db/migrate.ts";
import { allEvents, currentItems } from "../../src/events.ts";
import { exportReason } from "../../src/plane/export.ts";
import { accessTime } from "../../src/plane/read.ts";
import { withholdLookup } from "../../src/plane/withheld.ts";
import { createPlane, offboard, type PlaneDeps } from "../../src/plane.ts";
import {
  bundleRows,
  classCounts,
  isPortable,
  notPortable,
  subjectAccessOf,
  subjectAccessReport,
} from "../../src/portable.ts";
import type { MemoryItem, Policy } from "../../src/schema.ts";
import { disclosedEvent, disclosedItem, type EventView } from "../../src/visible.ts";
import { forEachBackend } from "../db/backends.ts";
import { fakeKeyProvider } from "../fakes/key-provider.ts";
import { seedFor } from "../generators.ts";
import { AT, id, item, testPolicy } from "../unit/plane/helpers.ts";

const person = (name: string, source: Actor["source"] = "user"): Actor => ({
  ...{ id: `person:${name}`, level: "person", source: source ?? "user" },
  memberships: [`person:${name}`, "team:core", "role:lead"],
});
const PEOPLE = [person("dana"), person("lee"), person("kim")] as const;
const SCOPES = ["own", "team:core", "role:lead"] as const;

const arbOp = fc.record({
  op: fc.constantFrom("write", "write", "write", "again", "promote", "grant", "read", "retire"),
  who: fc.nat({ max: 2 }),
  scope: fc.constantFrom(...SCOPES),
  model: fc.boolean(),
  k: fc.nat(),
});
const arbCase = fc.record({
  ops: fc.array(arbOp, { minLength: 6, maxLength: 30 }),
  mode: fc.constantFrom("redact" as const, "shred" as const),
  leave: fc.boolean(),
  odd: fc.boolean(),
});

/** The ids of the log's first two items made two that differ by a surrogate with no pair, by hand: one in SQL. */
function oddIds(db: Db): void {
  const ids = db
    .prepare("SELECT id FROM items ORDER BY id LIMIT 2")
    .all()
    .map((r) => String(r.id));
  const odd = ["\\ud800", "\\udc00"];
  for (const [n, was] of ids.entries()) {
    // The first keeps its row; the second is an item the first's lineage may name.
    const to = `odd ${odd[n]}`;
    const change = (table: string, key: string) => {
      for (const r of db.prepare(`SELECT ${key} AS k, body FROM ${table}`).all()) {
        const text = String(r.body).replaceAll(was, to);
        if (text !== r.body)
          db.prepare(`UPDATE ${table} SET body = ? WHERE ${key} = ?`).run(text, r.k as string);
      }
    };
    change("events", "seq");
    change("items", "id");
    db.prepare("UPDATE events SET item_id = ? WHERE item_id = ?").run("odd \ufffd", was);
    if (n === 0) db.prepare("UPDATE items SET id = ? WHERE id = ?").run("odd \ufffd", was);
  }
}

/** Makes the case's log; a call the plane refuses is part of it. */
async function made(db: Db, c: { ops: Op[]; mode: "redact" | "shred"; leave: boolean }) {
  migrate(db);
  const policy = {
    ...testPolicy(),
    ...(c.mode === "shred" ? { erasure: { mode: c.mode } } : {}),
  } as Policy;
  let n = 0;
  const deps: PlaneDeps = {
    ...{ db, policy, adapter: createFakeAdapter(), newId: () => id(600_000 + ++n) },
    ...(c.mode === "shred" ? { keyProvider: fakeKeyProvider({ seed: "export" }) } : {}),
  };
  const plane = createPlane(deps);
  const ids: string[] = [];
  const quiet = async (p: Promise<unknown>) => void (await p.catch(() => undefined));
  for (const op of c.ops) {
    const actor = PEOPLE[op.who] as Actor;
    const as = { ...actor, source: op.model ? ("model" as const) : ("user" as const) };
    const target = ids[op.k % Math.max(1, ids.length)];
    const write = (to: string, extra: Partial<MemoryItem> = {}) =>
      plane.write(
        as,
        item(1, {
          ...{ id: to, scope: op.scope === "own" ? actor.id : op.scope, owner: actor.id },
          content: `note ${op.k % 4}`,
          provenance: {
            ...{ kind: as.source, ref: "doc/1", hash: `sha256:${"ab".repeat(32)}` },
            actor: actor.id,
          },
          ...extra,
        } as Partial<MemoryItem>),
        AT,
      );
    if (op.op === "write") {
      const to = id(ids.length + 1);
      ids.push(to);
      await quiet(write(to, target === undefined || op.k % 3 > 0 ? {} : { lineage: [target] }));
    } else if (target === undefined) continue;
    else if (op.op === "again") await quiet(write(target, { version: 2 }));
    else if (op.op === "promote") await quiet(plane.promote(actor, target, "team:core", AT));
    else if (op.op === "read") await quiet(plane.readById(actor, target, { at: AT }));
    else if (op.op === "retire") await quiet(plane.retain(actor, "team:core", AT));
    else {
      const to = PEOPLE[(op.who + 1) % 3]?.id as string;
      const add = [
        { to, class: "semantic" as const, mode: "read" as const, expires: "2027-01-01T00:00:00Z" },
      ];
      await quiet(plane.changeGrants(actor, target, { add }, AT));
    }
  }
  if (c.leave)
    await quiet(
      offboard(
        deps,
        PEOPLE[1],
        { person: PEOPLE[1].id, roles: [{ scope: "role:lead", successor: PEOPLE[0].id }] },
        AT,
      ),
    );
  return { deps, plane };
}
type Op = typeof arbOp extends fc.Arbitrary<infer T> ? T : never;

/** The view and rows of an export as they were made before the card, from every item and event. */
function whole(deps: PlaneDeps, actor: Actor) {
  const { db, policy } = deps;
  const items = currentItems(db);
  const events = allEvents(db);
  const projected = new Map(items.map((i) => [i.id, i]));
  const at = accessTime(db, AT);
  const withheld = withholdLookup(db, at, policy);
  const view: EventView = {
    ...{ policy, at, current: (i) => projected.get(i) },
    ...(withheld === undefined ? {} : { withheld }),
  };
  const all = bundleRows(policy, actor, items, events);
  const shown = (row: (typeof all)[number]) => ({
    ...row,
    item: disclosedItem(actor, row.item, view),
    events: row.events.map((e) => disclosedEvent(actor, e, view)),
  });
  return { all, shown, items, events, view };
}

forEachBackend((backend) => {
  describe("what an export reads", () => {
    test("answers what the whole log gives, for each person", async () => {
      const name = "export reads";
      const seen = { rows: 0, derived: 0, erased: 0 };
      await fc.assert(
        fc.asyncProperty(arbCase, async (c) => {
          const db = backend.open();
          try {
            const { deps, plane } = await made(db, c);
            if (c.leave) seen.erased++;
            if (c.odd) oddIds(db);
            for (const actor of PEOPLE)
              for (const portable of [false, true]) {
                const was = whole(deps, actor);
                const kept = was.all.filter((r) => !portable || isPortable(r.portability));
                const left = was.all.filter((r) => portable && !isPortable(r.portability));
                const rows = kept.map(was.shown);
                const got = await plane.export(actor, AT, { portable });
                expect(JSON.stringify(got.rows)).toBe(JSON.stringify(rows));
                expect(got.left_out).toEqual(left.map(notPortable));
                expect(got.event.reason).toBe(
                  exportReason(rows, deps.policy, portable ? classCounts(left) : undefined),
                );
                seen.rows += rows.length;
                const now = whole(deps, actor);
                const report = subjectAccessReport(
                  ...([deps.policy, actor, got.rows, now.items, now.view, AT, now.events] as const),
                );
                expect(subjectAccessOf(db, deps.policy, actor, got.rows, AT)).toEqual(report);
                seen.derived += report.derived.shown.length;
              }
          } finally {
            db.close();
          }
        }),
        { seed: seedFor(`${name} ${backend.name}`), numRuns: backend.runs(40) },
      );
      for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(0);
    }, 300_000);

    test("reads no more rows for what other people did", async () => {
      const db = backend.open();
      try {
        const op = { scope: "own" as const, model: false, op: "write" as const };
        const mine = Array.from({ length: 5 }, (_, k) => ({ ...op, who: 0, k: 1 + 3 * k }));
        const { deps } = await made(db, { ops: mine, mode: "redact", leave: false });
        const rowsRead = async () => {
          let rows = 0;
          const counted: Db = {
            ...{ dialect: db.dialect, exec: (sql) => db.exec(sql), close: () => {} },
            transaction: (fn, o) => db.transaction(fn, o),
            prepare: (sql) => {
              const s = db.prepare(sql);
              return {
                run: (...p) => s.run(...p),
                get(...p) {
                  const r = s.get(...p);
                  rows += r === undefined ? 0 : 1;
                  return r;
                },
                all(...p) {
                  const r = s.all(...p);
                  rows += r.length;
                  return r;
                },
              };
            },
          };
          await createPlane({ ...deps, db: counted }).export(PEOPLE[0], AT);
          return rows;
        };
        const alone = await rowsRead();
        const lee = createPlane(deps);
        for (let k = 0; k < 30; k++) {
          const to = id(900 + k);
          const scope = PEOPLE[1].id;
          await lee.write(PEOPLE[1], item(1, { id: to, scope, owner: scope } as never), AT);
          await lee.readById(PEOPLE[1], to, { at: AT });
        }
        // Its own export is one event more, on no item.
        expect(await rowsRead()).toBe(alone);
      } finally {
        db.close();
      }
    }, 60_000);
  });
});

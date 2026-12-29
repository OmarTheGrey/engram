// An item as a plane before card GV72 recorded it: the allowed write event it
// appended, through the log's own door (appendEvent), for text the write gate
// refuses today (src/plane/text-gate.ts). A test that says what an older log
// still gives, or who it gives nothing, lays its log down with it.
import type { Db } from "../../src/db/db.ts";
import { soughtAs } from "../../src/db/values.ts";
import { appendEvent, rebuild } from "../../src/events.ts";
import type { MemoryEvent, MemoryItem } from "../../src/schema.ts";
import { AT } from "../unit/plane/helpers.ts";

/**
 * The log as it would be had each person of `names` acted under the id it gives
 * them, one the door refuses today: every event and explanation holds that id
 * in its body, a column what a database keeps of it, and the projection is made
 * again from them. For a log no chain is kept of. A name is a stand-in no other
 * text of the log holds.
 */
export function namedBefore(db: Db, names: Readonly<Record<string, string>>): void {
  for (const [stand, name] of Object.entries(names)) {
    const inner = JSON.stringify(name).slice(1, -1);
    for (const [table, keys] of [
      ["events", ["seq"]],
      ["explanations", ["read_id", "rank"]],
    ] as const)
      for (const r of db.prepare(`SELECT ${keys.join(", ")}, body FROM ${table}`).all()) {
        const body = String(r.body);
        if (!body.includes(stand)) continue;
        db.prepare(
          `UPDATE ${table} SET body = ? WHERE ${keys.map((k) => `${k} = ?`).join(" AND ")}`,
        ).run(body.replaceAll(stand, inner), ...keys.map((k) => r[k] as string | number));
      }
    db.prepare("UPDATE events SET actor = ? WHERE actor = ?").run(soughtAs(db, name), stand);
  }
  rebuild(db, { snapshots: false });
}

/** Appends the write of `item` as its author made it then; the store is not told. */
export function writtenBefore(
  db: Db,
  newId: () => string,
  item: MemoryItem,
  actor: string = item.provenance.actor,
  at: string = AT,
): MemoryEvent {
  return appendEvent(db, {
    id: newId(),
    ts: at,
    op: "write",
    item_id: item.id,
    actor,
    scope_from: null,
    scope_to: item.scope,
    decision: "allow",
    reason: "written before card GV72",
    policy_id: "test/write/before",
    item,
    schema_version: 1,
  });
}

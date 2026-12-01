// Card E2.16 (ADR 0039, decision 4): an adoption event's reason ends with a
// note naming the store item it judged, so a denied record is not re-gated
// on every read. Before this card the note was the plain sha256 of the
// record, so anyone who could read the event could confirm a guessed short
// secret by hashing guesses. With a key injected (PlaneDeps.digestKey) the
// note is an HMAC-SHA256 under that key: same bytes, same note, so the
// re-gating rule still holds, and no guess can be checked without the key.
import { createHash, createHmac } from "node:crypto";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { allEvents } from "../../../src/events.ts";
import { comparable } from "../../../src/plane/commit.ts";
import { adoptStoreItems, createPlane, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const owner = { id: "person:omar", level: "person" as const, memberships: ["person:omar"] };
const LATER = "2026-10-26T12:00:00Z";
const KEY = Buffer.from("an injected key of thirty-two by");
const OTHER = Buffer.from("another key, also thirty-two byt");

function importPolicy(): Policy {
  const base = testPolicy();
  return {
    ...base,
    write: base.write.map((r) => ({ ...r, allowed_sources: [...r.allowed_sources, "import"] })),
  };
}

/** A store holding one record the gate admits and one it denies (an episodic item, forbidden). */
async function seeded(digestKey?: Uint8Array) {
  const adapter = createFakeAdapter();
  await adapter.write(item(1, { scope: "person:omar" }));
  const denied = item(2, { scope: "person:omar", class: "episodic", content: "pin 4821" });
  await adapter.write(denied);
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter,
    policy: importPolicy(),
    newId: () => id(900_000 + ++n),
    ...(digestKey === undefined ? {} : { digestKey }),
  };
  const [listed] = (await adapter.list("person:omar")).filter((i) => i.id === id(2));
  return { deps, db, listed: listed as MemoryItem };
}

const deniedEvent = (db: PlaneDeps["db"]) =>
  allEvents(db).find((e) => e.item_id === id(2) && e.decision === "deny");

describe("adoption events name the store item by a keyed hash (card E2.16)", () => {
  test("with a key, the deny event's note is the HMAC-SHA256 of the record under that key, and no plain sha256", async () => {
    const { deps, db, listed } = await seeded(KEY);
    await adoptStoreItems(deps, owner, "person:omar", AT);
    const e = deniedEvent(db);
    const bytes = comparable(listed, []);
    const keyed = createHmac("sha256", KEY).update(bytes).digest("hex");
    const plain = createHash("sha256").update(bytes).digest("hex");
    expect(e?.reason.endsWith(`; store item hmac-sha256:${keyed}`)).toBe(true);
    expect(e?.reason).not.toContain(plain);
    // Every adoption event carries the keyed note, the allowed one too.
    for (const ev of allEvents(db))
      expect(ev.reason).toMatch(/; store item hmac-sha256:[0-9a-f]{64}$/);
  });

  test("the same record is not re-gated: a second adoption appends nothing", async () => {
    const { deps, db } = await seeded(KEY);
    await adoptStoreItems(deps, owner, "person:omar", AT);
    const before = allEvents(db).length;
    const report = await adoptStoreItems(deps, owner, "person:omar", LATER);
    expect(report).toMatchObject({ denied: 0, allowed: 0, unchanged: 2 });
    expect(allEvents(db).length).toBe(before);
  });

  test("another key gives another note for the same record", async () => {
    const a = await seeded(KEY);
    const b = await seeded(OTHER);
    await adoptStoreItems(a.deps, owner, "person:omar", AT);
    await adoptStoreItems(b.deps, owner, "person:omar", AT);
    const noteOf = (r: string | undefined) => r?.slice(r.lastIndexOf("; store item "));
    expect(noteOf(deniedEvent(a.db)?.reason)).not.toBe(noteOf(deniedEvent(b.db)?.reason));
  });

  test("a key changed between adoptions gates a denied record once more, then holds", async () => {
    const { deps, db } = await seeded(KEY);
    await adoptStoreItems(deps, owner, "person:omar", AT);
    const rekeyed = { ...deps, digestKey: OTHER };
    expect(await adoptStoreItems(rekeyed, owner, "person:omar", LATER)).toMatchObject({
      denied: 1,
    });
    expect(await adoptStoreItems(rekeyed, owner, "person:omar", LATER)).toMatchObject({
      denied: 0,
    });
    expect(allEvents(db).filter((e) => e.item_id === id(2) && e.decision === "deny")).toHaveLength(
      2,
    );
  });

  test("without a key the note stays the plain sha256, as before the card", async () => {
    const { deps, db, listed } = await seeded();
    await adoptStoreItems(deps, owner, "person:omar", AT);
    const plain = createHash("sha256").update(comparable(listed, [])).digest("hex");
    expect(deniedEvent(db)?.reason.endsWith(`; store item sha256:${plain}`)).toBe(true);
  });

  test("a key shorter than 16 bytes is refused when the plane is made", async () => {
    const { deps } = await seeded();
    expect(() => createPlane({ ...deps, digestKey: Buffer.from("short") })).toThrow(
      /digestKey must hold at least 16 bytes/,
    );
    expect(() => createPlane({ ...deps, digestKey: KEY })).not.toThrow();
  });
});

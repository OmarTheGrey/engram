// Card GV3's review, finding 1: a decision the indexed second look moved.
// Omar writes X ("alpha note") in his person scope, Sam an item of his own;
// Sam reads "alpha"; while the store is searched, Omar grants X to Sam.
// Before card GV3 the read compared every item it reached under the lock
// with the whole projection it read before the search: X was projected
// then, with the content it holds now, so X was neither a store hit nor a
// new or changed item, and was no candidate. The read returned Sam's own
// item, "1 of 1 candidates". The second look must decide the same: an
// item outside the snapshot's reach that an event named since is judged by
// the content the log says it held at the snapshot, not as new.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { createPlane, type Plane } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";

const POLICY = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const TEAM = "team:platform";
const OMAR: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", TEAM],
  source: "user",
};
const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam", TEAM],
  source: "user",
};
const AT = "2026-11-01T11:00:00Z";
const uuid = (n: number) => `01940000-0000-7000-8000-${String(n).padStart(12, "0")}`;

function item(n: number, scope: string, content: string): MemoryItem {
  return {
    id: uuid(n),
    class: "semantic",
    scope,
    owner: OMAR.id,
    content,
    provenance: { kind: "user", ref: "doc/1", hash: `sha256:${"0".repeat(64)}`, actor: OMAR.id },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
}

/** A plane whose store runs `during` once while a read awaits its search. */
function planeOn(db: Db): { plane: Plane; during: (fn: () => Promise<unknown>) => void } {
  migrate(db);
  const adapter = createFakeAdapter();
  const search = adapter.search?.bind(adapter);
  let hook: (() => Promise<unknown>) | undefined;
  if (search)
    adapter.search = async (query, scopes) => {
      const hits = await search(query, scopes);
      const run = hook;
      hook = undefined;
      if (run) await run();
      return hits;
    };
  let n = 0;
  const plane = createPlane({ db, adapter, policy: POLICY, newId: () => uuid(900 + ++n) });
  return { plane, during: (fn) => (hook = fn) };
}

forEachBackend((backend: Backend) => {
  test("a grant made while a read awaits the store's search does not make the granted item a candidate, as before card GV3", async () => {
    const db = backend.open();
    const { plane, during } = planeOn(db);
    const x = item(1, OMAR.id, "alpha note");
    await plane.write(OMAR, x, "2026-11-01T09:00:00Z");
    const own = { ...item(2, SAM.id, "alpha plan of my own"), owner: SAM.id };
    own.provenance = { ...own.provenance, actor: SAM.id };
    await plane.write(SAM, own, "2026-11-01T09:00:00Z");
    during(() =>
      plane.changeGrants(
        OMAR,
        x.id,
        { add: [{ to: SAM.id, class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" }] },
        AT,
      ),
    );
    const r = await plane.read(SAM, { text: "alpha", at: AT });
    expect(r.items.map((i) => i.id)).toEqual([uuid(2)]);
    expect(r.event.reason).toMatch(/^returned 1 of 1 candidates/);
    const stored = db.prepare("SELECT body FROM events WHERE id = ?").get(r.event.id);
    expect(JSON.parse(String(stored?.body)).item_ids).toEqual([uuid(2)]);
    // A read after the grant sees X, a candidate as any granted item is.
    const after = await plane.read(SAM, { text: "alpha", at: AT });
    expect(after.items.map((i) => i.id).sort()).toEqual([uuid(1), uuid(2)]);
    db.close();
  });
});

// Card TW8's review fix pass (ADR 0067): what the independent review found,
// each pinned. Two confirmations of one guess at once land one statement,
// on SQLite and on embedded Postgres; a ref that names a guess is no
// confirmation without the reason only Plane.confirm writes, so the profile
// and the export show no link for it; `asked` is the delegated surface's
// claim only; a statement id held by an item the actor may not read is
// answered as Plane.write answers it; a guess whose window has ended is
// confirmed with its window as it ended.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { InvalidCallError } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { allEvents } from "../../../src/events.ts";
import { CONFIRM_ALREADY_ID, confirmationOf, confirmationsOf } from "../../../src/plane/confirm.ts";
import { type Actor, createPlane } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { twinProfile } from "../../../src/twin/profile.ts";
import { writeFact } from "../../../src/twin/slots.ts";
import { forEachBackend } from "../../db/backends.ts";
import { fresh, id } from "./helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const PERSON = "person:dana";
const dana: Actor = { id: PERSON, level: "person", memberships: [PERSON], source: "user" };
const agent: Actor = { ...dana, source: "model" };
const sam: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam"],
  source: "user",
};
const T0 = "2026-12-01T09:00:00Z";
const T1 = "2026-12-01T10:00:00Z";
const T2 = "2026-12-01T11:00:00Z";

const guess = (n: number, over: Partial<MemoryItem> = {}): MemoryItem =>
  ({
    id: id(n),
    class: "semantic",
    scope: PERSON,
    owner: PERSON,
    content: `Dana prefers written updates, guess ${n}.`,
    provenance: {
      kind: "model",
      ref: "session/1",
      hash: `sha256:${"0".repeat(64)}`,
      actor: PERSON,
      model: "scripted/agent",
    },
    confidence: 0.7,
    valid_from: "2026-11-30T09:00:00Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
    ...over,
  }) as MemoryItem;

forEachBackend((backend) => {
  describe(`card TW8's review on ${backend.name}: two confirmations at once`, () => {
    test("land one statement and one link; the other is refused under engram/confirm/already", async () => {
      const db = backend.migrated();
      try {
        migrate(db);
        let n = 0;
        const plane = createPlane({
          db,
          adapter: createFakeAdapter(),
          policy: TWIN,
          newId: () => id(900_000 + ++n),
        });
        await plane.write(agent, guess(1), T0);
        const fact = await writeFact(
          { db, adapter: createFakeAdapter(), policy: TWIN, newId: () => id(800_000 + ++n) },
          agent,
          { fact: { facet: "preferences", key: "updates", value: "written" } },
          T0,
        );
        for (const g of [id(1), fact.item?.id as string]) {
          const [a, b] = await Promise.all([
            plane.confirm(dana, g, T1),
            plane.confirm(dana, g, T1),
          ]);
          expect([a.outcome, b.outcome].sort(), g).toEqual(["confirmed", "denied"]);
          const refused = a.outcome === "denied" ? a : b;
          expect(refused.event?.policy_id).toBe(CONFIRM_ALREADY_ID);
          expect(confirmationsOf(db, PERSON).filter((l) => l.proposal_id === g)).toHaveLength(1);
        }
      } finally {
        db.close();
      }
    });
  });
});

describe("card TW8's review: the link, the claim of asking, a held id, an ended window", () => {
  test("a user item whose ref names a guess, written by hand, is no confirmation: no confirms line, no export clause", async () => {
    const env = fresh(TWIN);
    await env.plane.write(agent, guess(1), T0);
    const forged = await writeFact(
      env.deps,
      dana,
      {
        fact: { facet: "preferences", key: "meetings", value: "mornings" },
        ref: `mine#confirms=${id(1)}`,
      },
      T1,
    );
    const statement = forged.item?.id as string;
    expect(forged.item?.provenance.kind).toBe("user");
    expect(confirmationOf(env.db, statement)).toBeUndefined();
    const profile = await twinProfile(env.plane, dana, PERSON, { at: T2 });
    const row = profile.facets.preferences.confirmed.find((e) => e.item_id === statement);
    expect(row?.confirms).toBeUndefined();
    const out = await env.plane.export(dana, T2);
    const exported = out.rows.find((r) => r.item.id === statement);
    expect(exported?.portability_reason).not.toContain("confirmed by its person");
  });

  test("asked is the delegated surface's claim only: the person's own call that states it is refused before the log is touched", async () => {
    const env = fresh(TWIN);
    await env.plane.write(agent, guess(1), T0);
    const before = allEvents(env.db).length;
    await expect(env.plane.confirm(dana, id(1), T1, { asked: "elicitation" })).rejects.toThrow(
      InvalidCallError,
    );
    await expect(env.plane.confirm(dana, id(1), T1, { asked: "elicitation" })).rejects.toThrow(
      /asked is stated only by a surface acting under delegation/,
    );
    expect(allEvents(env.db).length).toBe(before);
  });

  test("a statement id held by an item the actor may not read is answered as Plane.write answers it; one it may read is a usage error", async () => {
    const env = fresh(TWIN);
    await env.plane.write(agent, guess(1), T0);
    const samsItem = guess(50, {
      scope: sam.id,
      owner: sam.id,
      content: "Sam's own note.",
      provenance: { kind: "user", ref: "s", hash: `sha256:${"0".repeat(64)}`, actor: sam.id },
    });
    expect((await env.plane.write(sam, samsItem, T0)).event.decision).toBe("allow");
    const asWrite = await env.plane.write(
      dana,
      { ...guess(51), id: id(50), provenance: { ...guess(51).provenance, kind: "user" } },
      T1,
    );
    const confirmed = await env.plane.confirm(dana, id(1), T1, { id: id(50) });
    expect(confirmed.event?.policy_id).toBe(asWrite.event.policy_id);
    expect(confirmed.event?.reason).toContain("the item id is held by an item you cannot access");
    expect((await env.plane.checkConfirm(dana, id(1), T1, { id: id(50) })).policy_id).toBe(
      asWrite.event.policy_id,
    );
    // An id the actor may read: refused before the log is touched.
    await env.plane.write(
      dana,
      { ...guess(52), provenance: { ...guess(52).provenance, kind: "user" } },
      T0,
    );
    await expect(env.plane.confirm(dana, id(1), T1, { id: id(52) })).rejects.toThrow(
      InvalidCallError,
    );
  });

  test("a guess whose window has ended is confirmed with its window as it ended", async () => {
    const env = fresh(TWIN);
    await env.plane.write(agent, guess(1, { valid_to: "2026-11-30T18:00:00Z" }), T0);
    const c = await env.plane.confirm(dana, id(1), T1);
    expect(c.outcome, c.message).toBe("confirmed");
    expect(c.item?.valid_from).toBe("2026-11-30T09:00:00Z");
    expect(c.item?.valid_to).toBe("2026-11-30T18:00:00Z");
  });
});

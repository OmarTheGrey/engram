// Card GV62: a version that states no label keeps the one it replaces, over
// every path that makes a version of an item: through the real Plane, on
// SQLite and embedded Postgres, as the person (source user) and as their agent
// (source model). Who may state another label is label-owner.test.ts; the
// served routes, the command line and the MCP tools are tested in their own
// packages.
import { createFakeAdapter } from "@engram/adapters";
import { expect, test } from "vitest";
import type { Actor } from "../../../src/actor.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { itemById } from "../../../src/items.ts";
import { isClose } from "../../../src/oracle.ts";
import { adoptStoreItems } from "../../../src/plane/adopt.ts";
import { createPlane, type Plane } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { closedVersion } from "../../../src/supersede.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", "team:platform", "role:hr"],
  source: "user",
};
const AGENT: Actor = { ...DANA, source: "model" };
/** A colleague cleared for health, who owns nothing of Dana's. */
const HANA: Actor = {
  id: "person:hana",
  level: "person",
  memberships: ["person:hana", "team:platform", "role:hr"],
  source: "user",
};
/** A colleague cleared for general at normal alone. */
const _PAT: Actor = {
  id: "person:pat",
  level: "person",
  memberships: ["person:pat", "team:platform"],
  source: "user",
};
const LATER = "2026-10-25T13:00:00Z";
const END = "2026-10-20T00:00:00Z";
const HIGH = { sensitivity: "sensitive", category: "health", schema_version: 2 } as const;

const policy = (sensitivity: Policy["sensitivity"] = {}, over: Partial<Policy> = {}): Policy => {
  const base = testPolicy();
  return {
    ...base,
    write: base.write.map((w) => ({
      ...w,
      forbidden_classes: [],
      // An edited store record is adopted as `import`.
      allowed_sources: [...w.allowed_sources, "import" as const],
    })),
    sensitivity: {
      categories: ["general", "health", "pay"],
      clearance: [
        { member: "role:hr", reach: { general: "sensitive", health: "sensitive" } },
        { reader: "person", reach: { general: "normal" } },
      ],
      ...sensitivity,
    },
    ...over,
  } as Policy;
};
const note = (n: number, over: Parameters<typeof item>[1] = {}): MemoryItem =>
  item(n, { scope: DANA.id, owner: DANA.id, ...over });

function open(backend: Backend, p: Policy = policy()) {
  const db = backend.open();
  migrate(db);
  const adapter = createFakeAdapter();
  let n = 0;
  const deps = { db, adapter, policy: p, newId: () => id(900_000 + ++n) };
  const now = (m: number) => itemById(db, id(m)) as MemoryItem;
  return { db, adapter, deps, plane: createPlane(deps), now };
}
const label = (i: MemoryItem | null | undefined) => [i?.sensitivity, i?.category];
const next = (i: MemoryItem, over: Partial<MemoryItem> = {}): MemoryItem => {
  const { sensitivity: _s, category: _c, ...bare } = i;
  return { ...bare, version: i.version + 1, store_ref: null, schema_version: 1, ...over } as never;
};
const _reads = async (plane: Plane, who: Actor, n: number) =>
  (await plane.read(who, { at: LATER })).items.some((i) => i.id === id(n));

forEachBackend((backend) => {
  for (const [name, who] of [
    ["the person", DANA],
    ["their agent", AGENT],
  ] as const) {
    test(`a write, ${name}: a version that states no label, or one half of it, keeps the rest`, async () => {
      const { plane, now } = open(backend);
      await plane.write(DANA, note(1, HIGH), AT);
      const plain = await plane.write(who, next(now(1), { content: "new words" }), AT);
      expect(plain.event.decision, plain.event.reason).toBe("allow");
      expect(plain.event.reason).toContain("the label kept");
      expect(label(plain.item)).toEqual(["sensitive", "health"]);
      expect(label(now(1))).toEqual(["sensitive", "health"]);
      const half = await plane.write(
        who,
        next(now(1), { category: "health", schema_version: 2 }),
        AT,
      );
      expect(half.event.decision, half.event.reason).toBe("allow");
      expect(label(now(1))).toEqual(["sensitive", "health"]);
    });

    test(`a close, ${name}: the label stays, and the words stay whose they were`, async () => {
      for (const stated of [{}, HIGH, { sensitivity: "sensitive", schema_version: 2 }] as const) {
        const { plane, now } = open(backend);
        await plane.write(DANA, note(2, HIGH), AT);
        const before = now(2);
        const w = await plane.write(who, next(before, { valid_to: END, ...stated }), AT);
        expect(w.event.decision, w.event.reason).toBe("allow");
        expect(label(now(2))).toEqual(["sensitive", "health"]);
        expect(now(2).provenance).toEqual(before.provenance);
        expect(isClose(before, now(2))).toBe(true);
      }
      // A close that also states a more protective label is still a close.
      const { plane, now } = open(backend);
      await plane.write(DANA, note(3), AT);
      const before = now(3);
      const w = await plane.write(
        who,
        next(before, { valid_to: END, sensitivity: "private", schema_version: 2 }),
        AT,
      );
      expect(w.event.decision, w.event.reason).toBe("allow");
      expect(label(now(3))).toEqual(["private", undefined]);
      expect(now(3).provenance.kind).toBe("user");
      expect(isClose(before, now(3))).toBe(true);
    });

    test(`a supersession's close and a grant change, ${name}: the label stays`, async () => {
      const { plane, now } = open(backend);
      await plane.write(DANA, note(4, HIGH), AT);
      const close = {
        item_id: id(4),
        action: "close",
        relation: "supersedes",
        valid_to: END,
        reason: "a newer fact",
      } as unknown as Parameters<typeof closedVersion>[1];
      const w = await plane.write(who, closedVersion(now(4), close), AT);
      expect(w.event.decision, w.event.reason).toBe("allow");
      expect([...label(now(4)), now(4).provenance.kind]).toEqual(["sensitive", "health", "user"]);
      await plane.write(DANA, note(5, HIGH), AT);
      const grant = { to: "person:pat", class: "semantic", expires: "2026-12-01T00:00:00Z" };
      await plane.changeGrants(who, id(5), { add: [{ ...grant, mode: "read" }] } as never, AT);
      expect(label(now(5))).toEqual(["sensitive", "health"]);
    });
  }

  test("a promotion keeps the label: in place and to another scope", async () => {
    const { plane, now } = open(
      backend,
      policy(
        {
          defaults: [{ scope: "person", class: "episodic", level: "private", category: "health" }],
        },
        {
          promotion: {
            episodic_to_semantic: { confirmations: 1, or_review: true },
            procedural: { replay_k: 4, replay_n: 5 },
          },
        },
      ),
    );
    await plane.write(DANA, note(12, { ...HIGH, status: "candidate" }), AT);
    const place = await plane.promote(DANA, id(12), DANA.id, AT, { review: true });
    expect(place.decision, place.event.reason).toBe("allow");
    expect(label(now(12))).toEqual(["sensitive", "health"]);
    const rev: Actor = { ...HANA, memberships: [...HANA.memberships, DANA.id] };
    const wide = await plane.promote(rev, id(12), "team:platform", AT, { review: true });
    expect(wide.decision, wide.event.reason).toBe("allow");
    expect(label(wide.item)).toEqual(["sensitive", "health"]);
  });

  test("a retention sweep retires a labelled item with its label", async () => {
    const { plane, now } = open(
      backend,
      policy({}, { retention: [{ scope: "person", class: "semantic", ttl: 60 }] } as never),
    );
    await plane.write(DANA, note(14, HIGH), AT);
    await plane.retain(DANA, DANA.id, LATER);
    expect([now(14).status, ...label(now(14))]).toEqual(["retired", "sensitive", "health"]);
  });

  test("a store's record that lost its label is no new version, and one edited besides keeps it", async () => {
    const { db, deps, adapter, plane, now } = open(backend);
    await plane.write(DANA, note(15, HIGH), AT);
    await adapter.write(next(now(15), { version: now(15).version }));
    const events = () => Number(db.prepare("SELECT count(*) AS n FROM events").get()?.n);
    const before = events();
    for (let i = 0; i < 2; i++)
      expect(await adoptStoreItems(deps, DANA, DANA.id, AT)).toMatchObject({
        allowed: 0,
        denied: 0,
        unchanged: 1,
      });
    expect(events()).toBe(before);
    expect(label(now(15))).toEqual(["sensitive", "health"]);
    await adapter.write(next(now(15), { version: now(15).version, content: "edited by hand" }));
    expect(await adoptStoreItems(deps, DANA, DANA.id, AT)).toMatchObject({ allowed: 1 });
    expect([now(15).content, ...label(now(15))]).toEqual(["edited by hand", "sensitive", "health"]);
  });

  test("an unlabelled item under a policy with no sensitivity block is written as before: no label, no word of one", async () => {
    const { plane, now } = open(backend, testPolicy());
    await plane.write(DANA, note(16), AT);
    const w = await plane.write(AGENT, next(now(16), { content: "new words" }), AT);
    expect(w.event.decision, w.event.reason).toBe("allow");
    expect(w.event.reason).not.toContain("label");
    expect(now(16)).not.toHaveProperty("sensitivity");
    expect(now(16).schema_version).toBe(1);
    // A label held under such a policy stays, since a later policy may read it.
    await plane.write(DANA, note(17, HIGH), AT);
    await plane.write(AGENT, next(now(17), { content: "new words" }), AT);
    expect(label(now(17))).toEqual(["sensitive", "health"]);
  });
});

// bundleRows (card E9.8, docs/bundle.md): a bundle holds the items in the
// actor's own person scope and the actor's own items in the other scopes it
// may read, of every status, each with the visible events naming it and
// without their item state. Checked on events the real Plane appends.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, it } from "vitest";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { allEvents, appendEvent, currentItems } from "../../src/events.ts";
import {
  classOf,
  importMark,
  PORTABILITY_CLASSES,
  type PortabilityClass,
  portabilityClass,
} from "../../src/plane/origins.ts";
import { adoptStoreItems, createPlane } from "../../src/plane.ts";
import {
  BUNDLE_VERSION,
  bundleRows,
  exportable,
  importedWrite,
  isPortable,
} from "../../src/portable.ts";
import { type MemoryItem, type Provenance, ProvenanceKind } from "../../src/schema.ts";
import { type TwinProfile, twinProfile } from "../../src/twin/profile.ts";
import { eventVisibleTo } from "../../src/visible.ts";
import { AT, fresh, id, item, testPolicy } from "./plane/helpers.ts";

const omar = {
  id: "person:omar",
  level: "person" as const,
  memberships: ["person:omar", "team:platform"],
};
const sara = {
  id: "person:sara",
  level: "person" as const,
  memberships: ["person:sara", "team:platform", "person:omar"],
};

async function workload() {
  const w = fresh();
  const user = (a: typeof omar) => ({ ...a, source: "user" as const });
  // omar's own scope: his item, and one sara wrote there as a member.
  await w.plane.write(user(omar), item(1, { scope: "person:omar" }), AT);
  await w.plane.write(
    user(sara),
    item(2, { scope: "person:omar", owner: "person:sara", provenance: undefined as never }),
    AT,
  );
  await w.plane.write(
    user(sara),
    item(3, {
      scope: "person:omar",
      owner: "person:sara",
      provenance: { kind: "user", ref: "doc/3", hash: `sha256:${"0".repeat(64)}`, actor: "x" },
    }),
    AT,
  );
  // team:platform: omar's item and sara's.
  await w.plane.write(user(omar), item(4), AT);
  await w.plane.write(user(sara), item(5, { owner: "person:sara" }), AT);
  // sara's own scope, which omar is no member of.
  await w.plane.write(user(sara), item(6, { scope: "person:sara", owner: "person:sara" }), AT);
  // A second version of item 4 (version 2), then a denied write of item 1.
  await w.plane.write(user(omar), item(4, { version: 2, content: "fact four, revised" }), AT);
  await w.plane.write(user(omar), item(1, { version: 1, owner: "person:sara" }), AT);
  return w;
}

describe("bundleRows", () => {
  it("takes the actor's person scope whole and only its own items elsewhere", async () => {
    const w = await workload();
    const rows = bundleRows(w.policy, omar, currentItems(w.db), w.plane.events());
    expect(rows.map((r) => r.item.id)).toEqual([id(1), id(3), id(4)]);
    // item 2 failed the schema (no provenance) and was never stored.
    expect(rows[2]?.item.content).toBe("fact four, revised");
  });

  it("carries every visible event naming the item, in log order, without its item state", async () => {
    const w = await workload();
    const rows = bundleRows(w.policy, omar, currentItems(w.db), w.plane.events());
    const one = rows[0];
    expect(one?.events.map((e) => [e.op, e.decision])).toEqual([
      ["write", "allow"],
      ["write", "deny"],
    ]);
    const four = rows[2];
    expect(four?.events.map((e) => e.decision)).toEqual(["allow", "allow"]);
    for (const row of rows) for (const e of row.events) expect("item" in e).toBe(false);
    expect(four?.events[0]?.seq).toBeLessThan(four?.events[1]?.seq ?? 0);
  });

  it("follows the read matrix: a level that may not read a scope takes nothing from it", async () => {
    const w = await workload();
    const asTeam = { ...omar, level: "team" as const };
    const rows = bundleRows(w.policy, asTeam, currentItems(w.db), w.plane.events());
    // The test policy lets a team reader read team and org only, not person.
    expect(rows.map((r) => r.item.id)).toEqual([id(4)]);
  });

  it("takes items of every status, so a retired version a lineage names comes along", async () => {
    const w = await workload();
    const retired = { ...item(7, { scope: "person:omar" }), status: "retired" as const };
    expect(exportable(w.policy, omar, retired)).toBe(true);
    expect(exportable(w.policy, omar, { ...retired, scope: "person:sara" })).toBe(false);
    expect(exportable(testPolicy(), omar, { ...retired, scope: "org", owner: "person:sara" })).toBe(
      false,
    );
  });

  it("Plane.export returns the rows and appends one read event only its maker sees", async () => {
    const w = await workload();
    const before = w.plane.events().length;
    const { rows, event } = await w.plane.export(omar, AT);
    expect(rows.map((r) => r.item.id)).toEqual([id(1), id(3), id(4)]);
    expect(w.plane.events()).toHaveLength(before + 1);
    expect(event).toMatchObject({
      op: "read",
      actor: "person:omar",
      item_id: null,
      scope_from: null,
      scope_to: null,
      decision: "allow",
      policy_id: "test/read/person",
    });
    expect(event.reason).toMatch(/^exported 3 items with 5 events as a bundle under test v1/);
    expect(event.item_ids).toBeUndefined();
    expect(eventVisibleTo(omar, event, w.policy)).toBe(true);
    expect(eventVisibleTo(sara, event, w.policy)).toBe(false);
    await expect(w.plane.export({ ...omar, id: "" }, AT)).rejects.toThrow(/invalid actor/);
  });

  it("names its format version: 2 since card TW31 added each row's class", () => {
    expect(BUNDLE_VERSION).toBe(2);
  });
});

// Portability classes (card TW31, docs/bundle.md "Portability classes"):
// each row's class is computed at export from what the plane recorded, the
// item's provenance kind and the log's record of who made its current
// content, never stored and never read from a bundle.
describe("portabilityClass (card TW31)", () => {
  it("maps every provenance kind made by the person", () => {
    const expected: Record<Provenance["kind"], PortabilityClass> = {
      user: "provided",
      import: "provided",
      document: "observed",
      tool: "observed",
      model: "inferred",
      compaction: "inferred",
      external: "external",
    };
    for (const kind of ProvenanceKind.options)
      expect([kind, portabilityClass(kind, "person")]).toEqual([kind, expected[kind]]);
    expect([...PORTABILITY_CLASSES]).toEqual([
      "provided",
      "observed",
      "inferred",
      "external",
      "adopted",
    ]);
  });

  it("classes content found in a store and never taken up by the person as adopted, unless a model or another person wrote it", () => {
    expect(portabilityClass("import", "adopted")).toBe("adopted");
    expect(portabilityClass("tool", "adopted")).toBe("adopted");
    expect(portabilityClass("model", "adopted")).toBe("inferred");
    expect(portabilityClass("compaction", "adopted")).toBe("inferred");
    expect(portabilityClass("external", "adopted")).toBe("external");
  });

  it("classes what another principal made as external, a document or a tool result included", () => {
    // Since the review fix pass, observed is the person's own run's record
    // (ADR 0063 decision 4: a statistic over the person's own records), as
    // the profile's confirmed is: another principal's tool write is theirs.
    expect(portabilityClass("user", "other")).toBe("external");
    expect(portabilityClass("import", "other")).toBe("external");
    expect(portabilityClass("document", "other")).toBe("external");
    expect(portabilityClass("tool", "other")).toBe("external");
    expect(portabilityClass("model", "other")).toBe("inferred");
  });

  it("keeps only the provided and the observed as portable", () => {
    expect(PORTABILITY_CLASSES.filter(isPortable)).toEqual(["provided", "observed"]);
  });
});

describe("bundleRows: the class of each row (card TW31)", () => {
  /** A policy that admits every kind into person scope, and import everywhere. */
  const open = () => {
    const base = testPolicy();
    return {
      ...base,
      write: base.write.map((r) => ({
        ...r,
        allowed_sources: [...ProvenanceKind.options],
        forbidden_classes: [],
      })),
    };
  };
  const as = (a: typeof omar, source: Provenance["kind"]) => ({ ...a, source });

  async function kinds() {
    const w = fresh(open());
    for (const [n, kind] of [
      [11, "user"],
      [12, "document"],
      [13, "tool"],
      [14, "model"],
      [15, "compaction"],
      [16, "external"],
    ] as const) {
      const r = await w.plane.write(
        as(omar, kind),
        item(n, {
          scope: "person:omar",
          ...(kind === "model" || kind === "compaction"
            ? {
                provenance: {
                  kind,
                  ref: "m",
                  hash: `sha256:${"0".repeat(64)}`,
                  actor: "x",
                  model: "scripted/m1",
                },
              }
            : {}),
        }),
        AT,
      );
      expect(r.event.decision, r.event.reason).toBe("allow");
    }
    // sara's own statement, written into omar's person scope as a member.
    await w.plane.write(
      as(sara, "user"),
      item(17, { scope: "person:omar", owner: "person:sara" }),
      AT,
    );
    // omar's import, made by his import actor.
    await w.plane.write(
      { ...as(omar, "import"), id: "import:person:omar" },
      item(18, { scope: "person:omar" }),
      AT,
    );
    return w;
  }

  it("classes each row from its kind and who made its content", async () => {
    const w = await kinds();
    const rows = bundleRows(w.policy, omar, currentItems(w.db), w.plane.events());
    expect(rows.map((r) => [r.item.id, r.portability])).toEqual([
      [id(11), "provided"],
      [id(12), "observed"],
      [id(13), "observed"],
      [id(14), "inferred"],
      [id(15), "inferred"],
      [id(16), "external"],
      [id(17), "external"],
      [id(18), "provided"],
    ]);
  });

  it("with portable, keeps the provided and observed rows only", async () => {
    const w = await kinds();
    const rows = bundleRows(w.policy, omar, currentItems(w.db), w.plane.events(), {
      portable: true,
    });
    expect(rows.map((r) => [r.item.id, r.portability])).toEqual([
      [id(11), "provided"],
      [id(12), "observed"],
      [id(13), "observed"],
      [id(18), "provided"],
    ]);
  });

  it("classes adopted content as adopted until the person writes it through the plane", async () => {
    const inner = createFakeAdapter();
    await inner.write(item(21, { scope: "person:omar", kind: "user" }));
    await inner.write(item(22, { scope: "person:omar", kind: "model" }));
    await inner.write(item(23, { scope: "person:omar", kind: "user" }));
    const db = openSqlite(":memory:");
    migrate(db);
    let n = 0;
    const deps = { db, adapter: inner, policy: open(), newId: () => id(900_000 + ++n) };
    const plane = createPlane(deps);
    await adoptStoreItems(deps, omar, "person:omar", AT);
    const classes = () =>
      bundleRows(deps.policy, omar, currentItems(db), plane.events()).map((r) => [
        r.item.id,
        r.portability,
      ]);
    // Adoption records the store's owner as actor: the class still says it was found, not written.
    expect(allEvents(db).every((e) => e.actor === "person:omar")).toBe(true);
    expect(classes()).toEqual([
      [id(21), "adopted"],
      [id(22), "inferred"],
      [id(23), "adopted"],
    ]);
    // omar writes item 21's content anew as its next version: he stands behind it now.
    const held = currentItems(db).find((i) => i.id === id(21)) as MemoryItem;
    const r = await plane.write(as(omar, "user"), { ...held, version: held.version + 1 }, AT);
    expect(r.event.decision, r.event.reason).toBe("allow");
    expect(classes()).toEqual([
      [id(21), "provided"],
      [id(22), "inferred"],
      [id(23), "adopted"],
    ]);
  });

  it("follows a reviewer's promotion back to its source: it does not change whose content it is", async () => {
    const inner = createFakeAdapter();
    await inner.write(item(42, { scope: "person:omar", kind: "user" }));
    const db = openSqlite(":memory:");
    migrate(db);
    let n = 0;
    const deps = { db, adapter: inner, policy: open(), newId: () => id(900_000 + ++n) };
    const plane = createPlane(deps);
    await adoptStoreItems(deps, omar, "person:omar", AT);
    await plane.write(as(omar, "user"), item(43, { scope: "person:omar" }), AT);
    const lift = async (n: number) => {
      const r = await plane.promote(as(sara, "user"), id(n), "team:platform", AT, {
        review: true,
      });
      expect(r.event.decision, r.event.reason).toBe("allow");
      return (r.item as MemoryItem).id;
    };
    // sara, a reviewer, lifts an adopted memory and omar's own statement.
    const adopted = await lift(42);
    const stated = await lift(43);
    const rows = bundleRows(deps.policy, omar, currentItems(db), plane.events());
    const classOf = (i: string) => rows.find((r) => r.item.id === i)?.portability;
    expect([classOf(adopted), classOf(stated)]).toEqual(["adopted", "provided"]);
    // Had omar made the promotion himself, it would be his act: contentOrigin
    // reads a promotion by the person as the person's.
    const events = plane
      .events()
      .map((e) => (e.op === "promote" && e.item_id === adopted ? { ...e, actor: omar.id } : e));
    const mine = bundleRows(deps.policy, omar, currentItems(db), events);
    expect(mine.find((r) => r.item.id === adopted)?.portability).toBe("provided");
  });

  it("Plane.export says in its reason what each class counts and what portable left out", async () => {
    const w = await kinds();
    const all = await w.plane.export(omar, AT);
    expect(all.rows).toHaveLength(8);
    expect(all.portable).toBe(false);
    expect(all.classes).toEqual({ provided: 2, observed: 2, inferred: 2, external: 2, adopted: 0 });
    expect(all.omitted).toEqual({ provided: 0, observed: 0, inferred: 0, external: 0, adopted: 0 });
    expect(all.event.reason).toMatch(/^exported 8 items with \d+ events as a bundle under test v1/);
    expect(all.event.reason).toContain(
      "by portability class: provided 2, observed 2, inferred 2, external 2, adopted 0",
    );
    const portable = await w.plane.export(omar, AT, { portable: true });
    expect(portable.rows.map((r) => r.portability)).toEqual([
      "provided",
      "observed",
      "observed",
      "provided",
    ]);
    expect(portable.omitted).toEqual({
      provided: 0,
      observed: 0,
      inferred: 2,
      external: 2,
      adopted: 0,
    });
    expect(portable.event.reason).toMatch(/^exported 4 items with \d+ events as a portable bundle/);
    expect(portable.event.reason).toContain(
      "left out as not portable: inferred 2, external 2, adopted 0",
    );
    expect(portable.event).toMatchObject({ op: "read", item_id: null, decision: "allow" });
  });
});

// Card TW31's review fix pass: the class reads every save of the content,
// and the profile's standing and the export's class are one reading of the
// log (plane/origins.ts).
describe("the review fix pass (card TW31)", () => {
  const open = () => {
    const base = testPolicy();
    return {
      ...base,
      write: base.write.map((r) => ({
        ...r,
        allowed_sources: [...ProvenanceKind.options],
        forbidden_classes: [],
      })),
    };
  };
  const as = (a: typeof omar, source: Provenance["kind"]) => ({ ...a, source });
  const MODEL = { kind: "model" as const, ref: "m", hash: `sha256:${"0".repeat(64)}`, actor: "x" };

  it("keeps an agent's text inferred when the person saves the same content again under its id", async () => {
    const w = fresh(open());
    // The agent acts under omar's own id, with source model.
    const agent = await w.plane.write(
      as(omar, "model"),
      item(51, { scope: "person:omar", provenance: { ...MODEL, model: "scripted/m1" } }),
      AT,
    );
    expect(agent.event.decision, agent.event.reason).toBe("allow");
    // omar, at a terminal, saves the same content again as version 2.
    const held = currentItems(w.db).find((i) => i.id === id(51)) as MemoryItem;
    const again = await w.plane.write(
      as(omar, "user"),
      { ...held, version: 2, provenance: { ...held.provenance, kind: "user" } },
      AT,
    );
    expect(again.event.decision, again.event.reason).toBe("allow");
    // Since card TW61 the plane records the re-save at model itself.
    expect(again.item?.provenance.kind).toBe("model");
    const rows = bundleRows(w.policy, omar, currentItems(w.db), w.plane.events());
    expect(rows.map((r) => [r.item.id, r.portability])).toEqual([[id(51), "inferred"]]);
    expect(rows[0]?.portability_reason).toMatch(/^inferred: kind model; /);
    // A log written before card TW61, whose re-save was recorded at user, is
    // still read as the agent's: planted here as that plane wrote it. Before
    // card TW61 the plane's own write reached this clause, and this test
    // asserted it on that write.
    const raised = currentItems(w.db).find((i) => i.id === id(51)) as MemoryItem;
    appendEvent(w.db, {
      id: id(800_051),
      ts: AT,
      op: "write",
      item_id: id(51),
      actor: omar.id,
      scope_from: null,
      scope_to: raised.scope,
      decision: "allow",
      reason: "provenance set by the plane: source user (a log written before card TW61)",
      policy_id: "test/write/person",
      schema_version: 1,
      item: { ...raised, version: 3, provenance: { ...raised.provenance, kind: "user" } },
    });
    const old = bundleRows(w.policy, omar, currentItems(w.db), w.plane.events());
    expect(old.map((r) => [r.item.id, r.portability])).toEqual([[id(51), "inferred"]]);
    expect(old[0]?.portability_reason).toMatch(/^inferred: kind \w+/);
    expect(old[0]?.portability_reason).toContain("kind model recorded for the same content");
    const portable = await w.plane.export(omar, AT, { portable: true });
    expect(portable.rows).toEqual([]);
    expect(portable.omitted.inferred).toBe(1);
    // The profile reads the same: guessed, never confirmed.
    const profile = await twinProfile(w.plane, as(omar, "user"), "person:omar", { at: AT });
    expect(profileStandings(profile)).toEqual({ [id(51)]: "guessed" });
  });

  it("gives every item the profile lists the standing its export class names", async () => {
    const inner = createFakeAdapter();
    await inner.write(item(61, { scope: "person:omar", kind: "user" }));
    const db = openSqlite(":memory:");
    migrate(db);
    let n = 0;
    const deps = { db, adapter: inner, policy: open(), newId: () => id(900_000 + ++n) };
    const plane = createPlane(deps);
    await adoptStoreItems(deps, omar, "person:omar", AT);
    const write = async (who: Parameters<typeof plane.write>[0], it: MemoryItem) => {
      const r = await plane.write(who, it, AT);
      expect(r.event.decision, r.event.reason).toBe("allow");
    };
    await write(as(omar, "user"), item(62, { scope: "person:omar" }));
    await write(as(omar, "tool"), item(63, { scope: "person:omar" }));
    await write(
      as(omar, "model"),
      item(64, { scope: "person:omar", provenance: { ...MODEL, model: "scripted/m1" } }),
    );
    await write(
      { ...as(omar, "import"), id: "import:person:omar" },
      item(65, { scope: "person:omar" }),
    );
    await write(as(sara, "user"), item(66, { scope: "person:omar" }));
    await write(as(omar, "user"), item(67, { scope: "person:omar" }));
    // A reviewer lifts omar's statement and the adopted memory into the team.
    for (const k of [67, 61]) {
      const r = await plane.promote(as(sara, "user"), id(k), "team:platform", AT, { review: true });
      expect(r.event.decision, r.event.reason).toBe("allow");
    }
    const STANDING: Record<string, string> = {
      provided: "confirmed",
      observed: "confirmed",
      inferred: "guessed",
      adopted: "adopted",
      external: "external",
    };
    const rows = bundleRows(deps.policy, omar, currentItems(db), plane.events());
    const exported = Object.fromEntries(
      rows
        .filter((r) => r.item.status === "active")
        .map((r) => [r.item.id, STANDING[r.portability]]),
    );
    const profile = await twinProfile(plane, as(omar, "user"), "person:omar", { at: AT });
    const standings = profileStandings(profile);
    expect(Object.keys(standings).length).toBeGreaterThanOrEqual(7);
    for (const [itemId, standing] of Object.entries(standings))
      expect([itemId, standing]).toEqual([itemId, exported[itemId]]);
    // Each kind of content as the log made it, the two former differences included.
    const classOfRow = (k: number) => rows.find((r) => r.item.id === id(k))?.portability;
    expect([62, 63, 64, 65, 66].map(classOfRow)).toEqual([
      "provided",
      "observed",
      "inferred",
      "provided",
      "external",
    ]);
    const lifted = rows.filter((r) => r.item.scope === "team:platform");
    expect(lifted.map((r) => r.portability).sort()).toEqual(["adopted", "provided"]);
  });

  it("lets a version 2 row's class only lower what the import records", () => {
    const row = (portability: PortabilityClass, kind: Provenance["kind"] = "user") => ({
      item: item(71, { scope: "person:omar", kind }),
      events: [],
      portability,
    });
    const importer = { ...omar, source: "user" as const };
    const at = { id: id(72), scope: "person:omar", lineage: [] };
    const refOf = (p: PortabilityClass, kind?: Provenance["kind"]) =>
      importedWrite(importer, row(p, kind), at).item.provenance.ref;
    expect(refOf("provided")).toBe(`engram-bundle:${id(71)}`);
    expect(refOf("observed", "tool")).toBe(`engram-bundle:${id(71)}`);
    expect(refOf("external")).toBe(`engram-bundle:${id(71)}#portability=external`);
    expect(refOf("adopted")).toBe(`engram-bundle:${id(71)}#portability=adopted`);
    expect(refOf("inferred")).toBe(`engram-bundle:${id(71)}#portability=inferred`);
    // The mark lowers, whatever the kind: never raises.
    const origin = (ref: string) => ({
      adopted: false,
      by_owner: true,
      accepted: false,
      kind: "import" as const,
      basis: {
        first_seq: 1,
        by: "import" as const,
        kind_seq: null,
        accepted_seq: null,
        mark: importMark(ref) ?? null,
      },
    });
    expect(importMark(refOf("external"))).toBe("external");
    expect(importMark("engram-bundle:x#portability=provided")).toBeUndefined();
    expect(classOf("import", origin(refOf("provided")))).toBe("provided");
  });
});

/** Each item the profile lists, by id, with its standing. */
function profileStandings(profile: TwinProfile): Record<string, string> {
  const out: Record<string, string> = {};
  for (const section of Object.values(profile.facets))
    for (const list of Object.values(section)) for (const e of list) out[e.item_id] = e.standing;
  for (const list of Object.values(profile.unfaceted))
    for (const e of list) out[e.item_id] = e.standing;
  return out;
}

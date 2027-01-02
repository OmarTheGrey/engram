// Card GV72, ADR 0079: text a database cannot take puts the plane out of
// service for no one, whoever wrote it, and makes no two principals one. An id
// is refused at the door when it holds half of a surrogate pair, U+0000 or
// U+FFFD; content keeps any character, and is nested at most 64 levels deep.
// Held here, the same words on each backend:
//
// 1. A write names each field and what is wrong with it, never the text, as
//    one deny event under one rule; nothing reaches the store.
// 2. A store holds what others wrote in it: a record with such an owner, or
//    nested too deep for the plane's own check, is refused alone, once, and
//    every other record of the scope is adopted and read by anyone.
// 3. A grant change refuses such a holder, and takes one an older log holds off.
// 4. A version of an item an older log holds may keep the text it has, and
//    nothing carries it further: no new id, no copy, no promotion, no grant.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { recordDigest } from "../../../src/adapter.ts";
import { keepDigestKey } from "../../../src/crypto/digest-key.ts";
import { allEvents } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import { offboard } from "../../../src/plane/offboard.ts";
import { type Actor, adoptStoreItems, createPlane, type PlaneDeps } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import {
  CONTENT_NESTING_MAX,
  idProblem,
  nestedDeeper,
  storable,
  TEXT_ID,
} from "../../../src/text.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { writtenBefore } from "../../helpers/older-log.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

/** Each text no id holds, and what a refusal calls it. */
const ODD: [string, string, RegExp][] = [
  ["half of a pair", "\ud83d", /half of a surrogate pair/],
  ["the other half", "\ude00", /half of a surrogate pair/],
  ["U+0000", "\u0000", /U\+0000/],
  ["U+FFFD", "\ufffd", /U\+FFFD/],
];
const nested = (levels: number, list = false): MemoryItem["content"] => {
  let v: unknown = "amber";
  for (let i = 0; i < levels; i++) v = list && i < levels - 1 ? [v] : { a: v };
  return v as MemoryItem["content"];
};
const person = (name: string, ...more: string[]): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...more],
  source: "user",
});
const DANA = person("dana", "team:x", "team:y");
const SAM = person("sam", "team:x");

function world(backend: Backend, over: Partial<Policy> = {}) {
  const db = backend.migrated();
  let n = 0;
  const adapter = createFakeAdapter({ search: false });
  const plain = testPolicy();
  const deps: PlaneDeps = {
    db,
    adapter,
    policy: {
      ...plain,
      write: plain.write.map((r) => ({ ...r, allowed_sources: [...r.allowed_sources, "import"] })),
      ...over,
    } as Policy,
    newId: () => id(900_000 + ++n),
    retrieval: { pipeline: "index" },
  };
  return { db, adapter, deps, plane: createPlane(deps) };
}
const mine = (n: number, over: Record<string, unknown> = {}) =>
  item(n, { owner: DANA.id, scope: "team:x", content: "amber", ...over } as Partial<MemoryItem>);
const grant = (to: string) => ({
  to,
  class: "semantic" as const,
  mode: "read" as const,
  expires: "2027-06-01T00:00:00Z",
});
/** Whether a reason repeats any of it. */
const repeats = (said: string) => idProblem(said) !== null;

test("an id is whole characters without U+0000 or U+FFFD; depth is counted without a stack", () => {
  for (const [, odd] of ODD) {
    expect(idProblem(`person:a${odd}`)).not.toBeNull();
    expect(idProblem(odd)).not.toBeNull();
  }
  for (const sound of ["person:a", "person:\u{1f600}", "person:e\u0301", "org", "agent:pi/*"])
    expect([sound, idProblem(sound), storable(sound)]).toEqual([sound, null, true]);
  expect(storable("a\ufffd")).toBe(true);
  for (const list of [false, true]) {
    expect(nestedDeeper(nested(64, list), 64)).toBe(false);
    expect(nestedDeeper(nested(65, list), 64)).toBe(true);
    expect(nestedDeeper(nested(200_000, list), 64)).toBe(true);
  }
  expect(nestedDeeper("text", 0)).toBe(false);
  expect(nestedDeeper(null, 0)).toBe(false);
  expect(nestedDeeper({}, 0)).toBe(true);
});

forEachBackend((backend) => {
  describe(`the door, on ${backend.name}`, () => {
    test("a write that names someone so is one deny event that never repeats it", async () => {
      const { db, adapter, plane } = world(backend);
      let k = 0;
      for (const [, odd, words] of ODD) {
        const bad = `person:a${odd}`;
        const provenance = { ...mine(1).provenance, actor: bad };
        for (const [field, over] of [
          ["owner", { owner: bad }],
          ["provenance.actor", { provenance }],
          ["grants[0].to", { grants: [grant(bad)] }],
          ["grants[1].to", { grants: [grant("person:sam"), grant(`person:a${odd}*`)] }],
        ] as const) {
          const it = mine(++k, over);
          const before = allEvents(db).length;
          const checked = await plane.checkWrite(DANA, it, AT);
          expect(allEvents(db)).toHaveLength(before);
          const { event, item: written } = await plane.write(DANA, it, AT);
          expect(written).toBeNull();
          expect(event).toMatchObject({
            decision: "deny",
            policy_id: TEXT_ID,
            item_id: it.id,
            scope_to: "team:x",
          });
          expect(event.reason).toContain(`${field} holds`);
          expect(event.reason).toMatch(words);
          expect(repeats(event.reason)).toBe(false);
          expect(checked).toEqual({
            decision: "deny",
            policy_id: TEXT_ID,
            reason: event.reason,
          });
          expect(allEvents(db)).toHaveLength(before + 1);
          expect(await adapter.list("team:x")).toEqual([]);
        }
        // A scope has a form of its own, which holds none of it.
        const { event } = await plane.write(DANA, mine(++k, { scope: `team:x${odd}` }), AT);
        expect([event.decision, event.policy_id]).toEqual(["deny", "engram/write/schema"]);
      }
      // The next write of the same person, and the next reader, are answered.
      expect((await plane.write(DANA, mine(++k), AT)).event.decision).toBe("allow");
      expect((await plane.read(SAM, { at: AT })).items.map((i) => i.id)).toEqual([id(k)]);
    });

    test("content, a reference and a note keep any character, and a reader is given them back", async () => {
      const { plane } = world(backend);
      const all = ODD.map(([, odd]) => odd).join(" ");
      const contents: MemoryItem["content"][] = [
        `amber ${all}`,
        { note: `amber ${all}`, [`k${all}`]: [all] },
      ];
      for (const [i, content] of contents.entries()) {
        const provenance = { ...mine(1).provenance, ref: `doc/${all}`, session_entry_id: all };
        const { event } = await plane.write(DANA, mine(i + 1, { content, provenance }), AT);
        expect(event.decision, event.reason).toBe("allow");
      }
      const { items } = await plane.read(SAM, { text: `amber ${all}`, at: AT });
      expect(items.map((i) => i.content)).toEqual(expect.arrayContaining(contents));
      expect(items.every((i) => i.provenance.ref === `doc/${all}`)).toBe(true);
      const guard = await plane.guard(SAM, { question: `amber ${all}`, at: AT });
      expect(guard.items).toHaveLength(2);
      expect(await plane.explain(SAM, guard.event.id)).toHaveLength(2);
    });

    test("content is nested at most 64 levels deep, however much deeper it is", async () => {
      const { db, plane, adapter } = world(backend);
      let k = 0;
      for (const list of [false, true]) {
        const at = await plane.write(
          DANA,
          mine(++k, { content: nested(CONTENT_NESTING_MAX, list) }),
          AT,
        );
        expect(at.event.decision, at.event.reason).toBe("allow");
        for (const levels of [65, 1200, 20_000, 200_000]) {
          const before = allEvents(db).length;
          const deep = mine(++k, { content: nested(levels, list) });
          expect((await plane.checkWrite(DANA, deep, AT)).policy_id).toBe(TEXT_ID);
          const { event } = await plane.write(DANA, deep, AT);
          expect([event.decision, event.policy_id]).toEqual(["deny", TEXT_ID]);
          expect(event.reason).toContain("content is nested more than 64 levels deep");
          expect(allEvents(db)).toHaveLength(before + 1);
        }
      }
      expect(await adapter.list("team:x")).toHaveLength(2);
      expect((await plane.guard(SAM, { question: "amber", at: AT })).items).toHaveLength(2);
    });

    test("a record of a store is refused alone, once, and the scope's others are read by anyone", async () => {
      const { db, adapter, deps, plane } = world(backend);
      const records: [string, Record<string, unknown>][] = [
        ...ODD.map(([name, odd]) => [name, { owner: `person:a${odd}` }] as [string, object]),
        ["65 levels", { content: nested(65) }],
        ["100 levels of another", { content: { b: nested(100) } }],
        ["a place no column holds", { store_ref: { adapter: "fake", key: "a\u0000b" } }],
        ["1,200 levels", { content: nested(1200) }],
        // Past what the plane's own check, its hashes and its comparisons follow.
        ["3,000 levels", { content: nested(3000) }],
        ["100,000 levels", { content: nested(100_000) }],
      ].map(([n, o]) => [n, o] as [string, Record<string, unknown>]);
      await adapter.write(mine(1, { content: "amber first" }));
      const raw = records.map(([, over], i) => ({
        ...mine(i + 2, { store_ref: { adapter: adapter.name, key: id(i + 2) }, ...over }),
      })) as MemoryItem[];
      // As a store that keeps an item as text gives it back (Mem0's does).
      const listed = adapter.list;
      adapter.list = async (scope) => [
        ...raw.filter((r) => r.scope === scope),
        ...(await listed(scope)),
      ];
      const last = records.length + 2;
      await adapter.write(mine(last, { content: "amber last" }));
      // A grant the plane never recorded is dropped, not refused, and named by its fault.
      await adapter.write(
        mine(last + 1, { content: "amber granted", grants: [grant("person:a\ud83d")] }),
      );

      const first = await adoptStoreItems(deps, DANA, "team:x", AT);
      expect(first).toMatchObject({ listed: last + 1, allowed: 3, denied: records.length });
      expect(first.denials.map((d) => d.item_id)).toEqual(raw.map((r) => r.id));
      for (const d of first.denials) {
        expect(d.policy_id).toBe(TEXT_ID);
        expect(repeats(d.reason)).toBe(false);
      }
      const events = allEvents(db);
      expect(events.filter((e) => e.policy_id === TEXT_ID)).toHaveLength(records.length);
      expect(events.some((e) => repeats(e.reason))).toBe(false);
      // Refused once: the same records again add nothing to the log.
      for (let again = 0; again < 2; again++) {
        const next = await adoptStoreItems(deps, DANA, "team:x", AT);
        expect(next).toMatchObject({ allowed: 0, denied: 0, unchanged: 3 });
        // Each is named again (card GV54, item 20).
        expect(next.refusals.map((d) => d.item_id)).toEqual(raw.map((r) => r.id).sort());
      }
      expect(allEvents(db)).toHaveLength(events.length);
      const given = [id(1), id(last), id(last + 1)];
      expect((await plane.read(SAM, { at: AT })).items.map((i) => i.id).sort()).toEqual(given);
      expect(
        (await plane.guard(SAM, { question: "amber", at: AT })).items.map((i) => i.id).sort(),
      ).toEqual(given);
      // Mended in the store, it is adopted; a record the plane holds, spoilt there, is retired.
      raw[0] = { ...(raw[0] as MemoryItem), owner: DANA.id, content: "amber mended" } as MemoryItem;
      await adapter.write(mine(1, { owner: "person:a\u0000" }));
      const mended = await adoptStoreItems(deps, DANA, "team:x", AT);
      expect(mended).toMatchObject({ allowed: 1, denied: 1, retired: 1 });
      expect((await plane.read(SAM, { at: AT })).items.map((i) => i.id).sort()).toEqual(
        [id(2), id(last), id(last + 1)].sort(),
      );
    }, 60_000);

    test("a store that says what changed in it: the same refusals, and none of them read twice", async () => {
      const { db, adapter, deps, plane } = world(backend);
      const digest = keepDigestKey(db, { newKey: () => new Uint8Array(32).fill(7) });
      const at = (n: number, over: Record<string, unknown>) =>
        mine(n, { store_ref: { adapter: adapter.name, key: id(n) }, ...over });
      const files = new Map<string, [string, MemoryItem]>(
        [
          at(1, {}),
          at(2, { owner: "person:a\u0000b" }),
          at(3, { content: nested(65) }),
          at(4, { content: nested(100_000) }),
        ].map((i) => [i.id, ["1", i]]),
      );
      const read: string[] = [];
      adapter.survey = async () => ({
        basis: "one",
        certain: true,
        units: [...files].map(([key, [stamp]]) => ({ key, stamp })),
        read: async (keys) => {
          read.push(...keys);
          return {
            units: keys.flatMap((key) => {
              const [stamp, held] = files.get(key) ?? [];
              return stamp === undefined ? [] : [{ key, stamp, items: [held as MemoryItem] }];
            }),
            diagnostics: [],
          };
        },
      });
      const adopt = () => adoptStoreItems({ ...deps, digest }, DANA, "team:x", AT);
      expect(await adopt()).toMatchObject({ listed: 4, allowed: 1, denied: 3 });
      const length = allEvents(db).length;
      // The item just adopted is read once more, and the refused ones with their marks.
      await adopt();
      read.length = 0;
      const quiet = await adopt();
      expect(quiet).toMatchObject({ listed: 4, allowed: 0, denied: 0, unchanged: 1, refused: 3 });
      expect(quiet.refusals.map((d) => d.key)).toEqual([id(2), id(3), id(4)]);
      expect(read).toEqual([]);
      expect(allEvents(db)).toHaveLength(length);
      expect((await plane.read(SAM, { at: AT })).items.map((i) => i.id)).toEqual([id(1)]);
      // Spoilt in the store: refused, and the version the plane held retired.
      files.set(id(1), ["2", at(1, { content: nested(100_000) })]);
      expect(await adopt()).toMatchObject({ allowed: 0, denied: 1, retired: 1 });
      await adopt();
      read.length = 0;
      expect(await adopt()).toMatchObject({ denied: 0, retired: 0, unchanged: 0, refused: 4 });
      expect(read).toEqual([]);
    });

    test("a file's name may hold U+FFFD, which is no one's id", async () => {
      const { adapter, deps, plane } = world(backend);
      const key = "r\ufffdsum\ufffd.md";
      const file = mine(1, { store_ref: { adapter: adapter.name, key } });
      adapter.list = async () => [file];
      expect(await adoptStoreItems(deps, DANA, "team:x", AT)).toMatchObject({
        allowed: 1,
        denied: 0,
      });
      expect((await plane.read(SAM, { at: AT })).items[0]?.store_ref?.key).toBe(key);
    });

    test("an older record nested deeper, held as it is, stays the plane's", async () => {
      const { db, adapter, deps, plane } = world(backend);
      const deep = mine(1, { content: { note: "amber", v: nested(1200) } });
      const store_ref = await adapter.write(deep);
      writtenBefore(db, deps.newId, { ...deep, store_ref } as MemoryItem);
      const length = allEvents(db).length;
      const report = await adoptStoreItems(deps, DANA, "team:x", AT);
      expect(report).toMatchObject({ unchanged: 1, denied: 0, retired: 0 });
      expect(allEvents(db)).toHaveLength(length);
      expect((await plane.read(SAM, { at: AT })).items.map((i) => i.id)).toEqual([id(1)]);
    });

    for (const conditional of [true, false])
      test(`a record under an erased id is purged, deeper than its hashes go${conditional ? "" : ", by a store with no conditional delete"}`, async () => {
        const { db, adapter, deps, plane } = world(backend);
        const own = mine(1, { scope: DANA.id });
        expect((await plane.write(DANA, own, AT)).event.decision).toBe("allow");
        await offboard(deps, DANA, { person: DANA.id, roles: [] }, AT);
        // Given back as a store that keeps an item as text gives it.
        const raw = {
          ...own,
          content: nested(3000),
          store_ref: { adapter: adapter.name, key: id(1) },
        };
        let there: MemoryItem | undefined = raw as MemoryItem;
        const listed = adapter.list;
        adapter.list = async (scope) => [
          ...(there !== undefined && scope === DANA.id ? [there] : []),
          ...(await listed(scope)),
        ];
        adapter.read = async () => there;
        adapter.delete = async () => {
          there = undefined;
        };
        if (conditional)
          adapter.deleteIf = async (_ref, expected) => {
            if (there === undefined) return "absent";
            if (recordDigest(there) !== expected) return "changed";
            there = undefined;
            return "deleted";
          };
        else delete adapter.deleteIf;
        const report = await adoptStoreItems(deps, DANA, DANA.id, AT);
        expect(report.denials.map((d) => d.policy_id)).toEqual(["engram/adopt/erased"]);
        expect([there, report.deferred]).toEqual([undefined, 0]);
        expect(allEvents(db).at(-1)?.policy_id).toBe("engram/adopt/erased");
      });

    test("an older record an erasure took out goes from the store again, however deep it is", async () => {
      const { db, adapter, deps } = world(backend);
      const own = { scope: DANA.id, content: { note: "amber", v: nested(1200) } };
      const deep = mine(1, own);
      const store_ref = await adapter.write(deep);
      writtenBefore(db, deps.newId, { ...deep, store_ref } as MemoryItem);
      const report = await offboard(deps, DANA, { person: DANA.id, roles: [] }, AT);
      expect(report.erased.items).toEqual([id(1)]);
      // A copy restored: erased is what it is refused as, so the plane deletes it.
      await adapter.write(deep);
      const back = await adoptStoreItems(deps, DANA, DANA.id, AT);
      expect(back.denials.map((d) => d.policy_id)).toEqual(["engram/adopt/erased"]);
      expect(await adapter.list(DANA.id)).toEqual([]);
    });

    test("a grant change refuses such a holder, and takes one an older log holds off", async () => {
      const { db, deps, plane } = world(backend);
      expect((await plane.write(DANA, mine(1), AT)).event.decision).toBe("allow");
      for (const [, odd, words] of ODD) {
        const before = allEvents(db).length;
        const { event } = await plane.changeGrants(
          DANA,
          id(1),
          { add: [grant("person:sam"), grant(`person:a${odd}`)] },
          AT,
        );
        expect([event.decision, event.policy_id]).toEqual(["deny", TEXT_ID]);
        expect(event.reason).toMatch(words);
        expect(repeats(event.reason)).toBe(false);
        expect(allEvents(db)).toHaveLength(before + 1);
      }
      expect(itemById(db, id(1))?.grants).toEqual([]);
      for (const [i, [, odd]] of ODD.entries()) {
        const held = [grant(`person:a${odd}`), grant("person:gil")];
        writtenBefore(db, deps.newId, mine(10 + i, { grants: held }));
        // Another change leaves it where it is; its own removal is its owner's.
        const added = await plane.changeGrants(
          DANA,
          id(10 + i),
          { add: [grant("person:sam")] },
          AT,
        );
        expect(added.decision, added.event.reason).toBe("allow");
        const off = await plane.changeGrants(DANA, id(10 + i), { remove: [held[0] as never] }, AT);
        expect(off.decision, off.event.reason).toBe("allow");
        expect(repeats(off.event.reason)).toBe(false);
        expect(itemById(db, id(10 + i))?.grants.map((g) => g.to)).toEqual([
          "person:gil",
          "person:sam",
        ]);
      }
    });

    test("an item an older log holds keeps its text in its own versions, and nothing carries it on", async () => {
      const { db, adapter, deps, plane } = world(backend);
      const cases: [string, Record<string, unknown>][] = [
        ["an owner", { owner: "person:a\ud83d" }],
        ["an author", { provenance: { ...mine(1).provenance, actor: "person:a\ud83d" } }],
        ["a holder", { grants: [grant("person:a\ud83d")] }],
        ["depth", { content: nested(200) }],
      ];
      for (const [i, [name, over]] of cases.entries()) {
        const held = mine(i + 1, { content: `amber ${i}`, ...over });
        writtenBefore(db, deps.newId, held, DANA.id);
        const say = (it: MemoryItem, by = DANA) => plane.write(by, it, AT);
        const closed = { ...held, version: 2, valid_to: "2026-12-01T00:00:00Z" } as MemoryItem;

        // Who may not read it is told what a free id is told, and nothing of it.
        const far = person("far", "team:z");
        const moved = { ...held, scope: "team:z" } as MemoryItem;
        const free = await say({ ...moved, id: id(700 + i) } as MemoryItem, far);
        const taken = await say(moved, far);
        expect(taken.event.policy_id, name).toBe(TEXT_ID);
        expect(taken.event.reason).toBe(free.event.reason);

        // A new id, a copy that names it, and a version that moves the text elsewhere.
        for (const copy of [
          { ...held, id: id(100 + i) },
          { ...held, id: id(200 + i), lineage: [held.id] },
          { ...held, id: id(300 + i), scope: DANA.id },
          // The same item, moved by its owner to readers who never had the text.
          { ...held, scope: "team:y", version: 2 },
        ])
          expect((await say(copy as MemoryItem)).event.policy_id, name).toBe(TEXT_ID);
        const elsewhere = {
          owner: { ...held, provenance: { ...held.provenance, actor: held.owner } },
          author: { ...held, grants: [grant(held.provenance.actor)] },
          holder: {
            ...held,
            grants: [...held.grants, { ...grant("person:a\ud83d"), class: "episodic" }],
          },
          depth: { ...held, content: { again: held.content } },
        }[["owner", "author", "holder", "depth"][i] as "owner"] as MemoryItem;
        expect((await say({ ...elsewhere, version: 2 } as MemoryItem)).event.policy_id, name).toBe(
          TEXT_ID,
        );
        // A promotion into a wider scope makes a new item: of its owner and its
        // content, which it is refused for; its author is the promoter, and it
        // carries no grant but its owner's own. One in place makes none.
        const waiting = { ...held, id: id(400 + i), status: "candidate" } as MemoryItem;
        writtenBefore(db, deps.newId, waiting, DANA.id);
        const reviewer = person("rae", "team:x", "org");
        for (const approve of [{}, { review: true }]) {
          const wider = await plane.promote(reviewer, waiting.id, "org", AT, approve);
          if (name === "an owner" || name === "depth")
            expect([wider.decision, wider.event.policy_id], name).toEqual(["deny", TEXT_ID]);
          else {
            expect(wider.decision, `${name}: ${wider.event.reason}`).not.toBe("deny");
            if (wider.item !== null) {
              expect(wider.item.provenance.actor).toBe(reviewer.id);
              expect(wider.item.grants).toEqual([]);
            }
          }
        }
        const again = { ...waiting, id: id(500 + i), content: `amber again ${i}` } as MemoryItem;
        writtenBefore(db, deps.newId, again, DANA.id);
        const inPlace = await plane.promote(reviewer, again.id, "team:x", AT, { review: true });
        expect(inPlace.decision, `${name}: ${inPlace.event.reason}`).toBe("allow");

        // Its own version, by a member who may write it, keeps it.
        const own = await say(closed);
        expect(own.event.decision, `${name}: ${own.event.reason}`).toBe("allow");
        expect(itemById(db, held.id)).toMatchObject({ version: 2, content: held.content });
      }
      const ids = (await adapter.list("team:x")).map((i) => i.id);
      expect(ids.sort()).toEqual(cases.flatMap((_, i) => [id(i + 1), id(500 + i)]).sort());
      expect(await adapter.list(DANA.id)).toEqual([]);
      expect(
        allEvents(db)
          .filter((e) => e.decision === "deny")
          .some((e) => repeats(e.reason)),
      ).toBe(false);
    }, 60_000);
  });
});

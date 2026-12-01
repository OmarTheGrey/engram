// Card RD2: a refusal reveals no more than the reader may see. Each case is
// an existence oracle an earlier review pinned as a known gap, now closed in
// core, so every surface agrees: what an actor is told about something it
// may not see is what it would be told were the thing never there.
//
// - A write or a check under an id an offboarding erased or swept, by an
//   actor who may not read the scope it lived in, is refused as a write
//   under a held id it cannot access is: the same rule id and the same
//   reason (finding 2026-11-28-e8-16-finding-erased-rule-id.md).
//
// Counterexample style: dana writes into her person scope and is offboarded
// by hr; sam holds an item of his own; mallory is a member of nothing else.
import { describe, expect, test } from "vitest";
import { UnknownReadError } from "../../src/actor.ts";
import { itemById } from "../../src/items.ts";
import { type Actor, offboard, readCounts, readerCounts } from "../../src/plane.ts";
import type { MemoryEvent } from "../../src/schema.ts";
import { disclosedEvent, visibleEvents } from "../../src/visible.ts";
import { fresh, id, item, testPolicy } from "../unit/plane/helpers.ts";

const AT = "2026-11-30T10:00:00Z";
const LATER = "2026-11-30T11:00:00Z";

const person = (name: string, more: string[] = []): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...more],
  source: "user",
});
const dana = person("dana");
const sam = person("sam");
const mallory = person("mallory");
const hr = person("hr", ["person:dana"]);

const own = (who: Actor, n: number, over = {}) =>
  item(n, { scope: who.memberships[0], owner: who.id, content: `${who.id}'s note ${n}`, ...over });

/** An event with the asked id, its own id, seq and time made neutral. */
const neutral = (e: MemoryEvent, asked?: string) => {
  const { id: _id, seq: _seq, ts: _ts, ...rest } = e;
  const text = JSON.stringify(rest);
  return JSON.parse(asked === undefined ? text : text.replaceAll(asked, "<asked>"));
};

/** dana's item 1 erased by her offboarding, and sam's item 2 held. */
async function world() {
  const w = fresh(testPolicy());
  expect((await w.plane.write(dana, own(dana, 1), AT)).event.decision).toBe("allow");
  expect((await w.plane.write(sam, own(sam, 2), AT)).event.decision).toBe("allow");
  const report = await offboard(w.deps, hr, { person: "person:dana", roles: [] }, AT);
  expect(report.erased.items).toContain(id(1));
  return w;
}

describe("RD2: a write under an erased id tells a non-member no more than a held id does", () => {
  test("mallory's write and check under the erased id answer as under sam's held id", async () => {
    const w = await world();
    const erased = await w.plane.write(mallory, own(mallory, 1), LATER);
    const held = await w.plane.write(mallory, own(mallory, 2), LATER);
    expect(held.event).toMatchObject({ decision: "deny", policy_id: "engram/write/membership" });
    expect(neutral(erased.event, id(1))).toEqual(neutral(held.event, id(2)));
    const checks = [
      w.plane.checkWrite(mallory, own(mallory, 1), LATER),
      w.plane.checkWrite(mallory, own(mallory, 2), LATER),
    ];
    const [c1, c2] = await Promise.all(checks);
    expect(JSON.stringify(c1).replaceAll(id(1), "<asked>")).toBe(
      JSON.stringify(c2).replaceAll(id(2), "<asked>"),
    );
  });

  test("a member of the erased scope is still told the id was erased, under engram/write/erased", async () => {
    const w = await world();
    const r = await w.plane.write(hr, own(hr, 1), LATER);
    expect(r.event).toMatchObject({ decision: "deny", policy_id: "engram/write/erased" });
    expect(r.event.reason).toMatch(/erased with person:dana at an offboarding/);
  });
});

describe("RD2: explain answers another actor's read as an unknown read id", () => {
  test("mallory asking about sam's read and about an id no read holds gets one error, word for word but for the id", async () => {
    const w = await world();
    const samRead = await w.plane.read(sam, { at: LATER });
    const unknown = id(424242);
    const errorOf = async (readId: string) => {
      try {
        await w.plane.explain(mallory, readId);
      } catch (e) {
        return e as Error;
      }
      throw new Error(`explain of ${readId} was answered`);
    };
    const another = await errorOf(samRead.event.id);
    const none = await errorOf(unknown);
    expect(another).toBeInstanceOf(UnknownReadError);
    expect(none).toBeInstanceOf(UnknownReadError);
    expect(another.name).toBe(none.name);
    expect(another.message.replaceAll(samRead.event.id, "<asked>")).toBe(
      none.message.replaceAll(unknown, "<asked>"),
    );
    // Its reader is still answered.
    expect(await w.plane.explain(sam, samRead.event.id)).toEqual(samRead.explanations);
  });
});

describe("RD2: what a reader is shown of its read never counts the items outside its reach", () => {
  const COUNT = /\d+ projected items? outside the reader's reach/;

  test("mallory's read, as returned, listed in her events and counted for her explain, is her read on an empty log", async () => {
    const w = await world();
    const empty = fresh(testPolicy());
    const shown = await w.plane.read(mallory, { text: "note", at: LATER });
    const bare = await empty.plane.read(mallory, { text: "note", at: LATER });
    expect(shown.event.reason).not.toMatch(COUNT);
    expect(neutral(shown.event)).toEqual(neutral(bare.event));
    expect(shown.filtered).toBe(bare.filtered);
    // Her timeline shows the same reason.
    const listed = visibleEvents(mallory, w.plane.events(), {
      policy: w.policy,
      at: LATER,
      current: () => undefined,
    }).find((e) => e.id === shown.event.id);
    expect(listed?.reason).toBe(shown.event.reason);
    // The counts she is given parse, with no out-of-reach number.
    const counts = readerCounts(listed as MemoryEvent);
    expect(counts).not.toBeNull();
    expect(counts?.out_of_reach).toBeUndefined();
    expect(counts?.returned).toBe(0);
  });

  test("the log keeps the count, for the operator's audit", async () => {
    const w = await world();
    const shown = await w.plane.read(mallory, { text: "note", at: LATER });
    const stored = w.plane.events().find((e) => e.id === shown.event.id) as MemoryEvent;
    expect(stored.reason).toMatch(COUNT);
    expect(readCounts(stored)?.out_of_reach).toBe(1);
  });

  test("a by-id read is shown without the count too", async () => {
    const w = await world();
    const shown = await w.plane.readById(mallory, id(2), { at: LATER });
    expect(shown.event.reason).not.toMatch(COUNT);
    expect(shown.event.reason).toMatch(/; read by id /);
  });
});

describe("RD2: a retire reason names a successor only to who may ask for it by id", () => {
  /** omar's item in his person scope, promoted by ops-member kim into team:ops under review. */
  async function promoted() {
    const w = fresh(testPolicy());
    const omar = person("omar", ["team:platform"]);
    const kim = person("kim", ["person:omar", "team:ops"]);
    const ops = person("ops", ["team:ops"]);
    expect((await w.plane.write(omar, own(omar, 5), AT)).event.decision).toBe("allow");
    const p = await w.plane.promote(kim, id(5), "team:ops", AT, { review: true });
    expect(p.decision).toBe("allow");
    const successor = (p.item as { id: string }).id;
    const view = { policy: w.policy, at: LATER, current: (i: string) => itemById(w.db, i) };
    const retire = (viewer: Actor) =>
      visibleEvents(viewer, w.plane.events(), view).find(
        (e) => e.op === "retire" && e.item_id === id(5),
      ) as MemoryEvent;
    return { w, omar, kim, ops, successor, retire };
  }

  test("omar, the source's owner, who may not read team:ops, is told of the promotion without its id", async () => {
    const { omar, successor, retire } = await promoted();
    const shown = retire(omar);
    expect(shown.reason).not.toContain(successor);
    expect(shown.reason).toBe("superseded by its promotion to a semantic item in team:ops");
  });

  test("omar's whole timeline names the successor nowhere", async () => {
    const { w, omar, successor } = await promoted();
    const view = { policy: w.policy, at: LATER, current: (i: string) => itemById(w.db, i) };
    const timeline = visibleEvents(omar, w.plane.events(), view);
    expect(timeline.map((e) => e.op)).toEqual(["write", "promote", "retire"]);
    expect(JSON.stringify(timeline)).not.toContain(successor);
  });

  test("the promoter and a member of the target are shown the id", async () => {
    const { w, kim, successor, retire } = await promoted();
    expect(retire(kim).reason).toBe(
      `superseded by ${successor}, its promotion to a semantic item in team:ops`,
    );
    const both = person("lin", ["person:omar", "team:ops"]);
    expect(retire(both).reason).toContain(successor);
    // The log keeps it whole.
    const logged = w.plane.events().find((e) => e.op === "retire" && e.item_id === id(5));
    expect(logged?.reason).toContain(successor);
  });
});

describe("RD2 review RD2-2: an import-sourced writer is told nothing of the held item's provenance", () => {
  test("mallory at source import: her refusal under sam's model-written id equals hers under the erased id", async () => {
    // A policy whose person rule admits import, so the erased id reaches the plane's refusal.
    const base = testPolicy();
    const w = fresh({
      ...base,
      write: base.write.map((r) => ({ ...r, allowed_sources: [...r.allowed_sources, "import"] })),
    } as typeof base);
    const samModel = { ...sam, source: "model" as const };
    expect((await w.plane.write(dana, own(dana, 1), AT)).event.decision).toBe("allow");
    expect((await w.plane.write(samModel, own(sam, 2), AT)).event.decision).toBe("allow");
    await offboard(w.deps, hr, { person: "person:dana", roles: [] }, AT);
    const importer = { ...mallory, source: "import" as const };
    const held = await w.plane.write(importer, own(mallory, 2), LATER);
    const erased = await w.plane.write(importer, own(mallory, 1), LATER);
    expect(held.event.policy_id).toBe("engram/write/membership");
    expect(held.event.reason).not.toMatch(/model|the plane's item of that id/);
    expect(neutral(held.event, id(2))).toEqual(neutral(erased.event, id(1)));
    const [c1, c2] = await Promise.all([
      w.plane.checkWrite(importer, own(mallory, 2), LATER),
      w.plane.checkWrite(importer, own(mallory, 1), LATER),
    ]);
    expect(JSON.stringify(c1).replaceAll(id(2), "<asked>")).toBe(
      JSON.stringify(c2).replaceAll(id(1), "<asked>"),
    );
  });
});

describe("RD2 review RD2-4: the promotion event and the retire reason follow one rule for the successor", () => {
  const SUCC = id(77);
  const base = {
    seq: 1,
    ts: AT,
    actor: "person:kim",
    scope_from: "person:omar",
    scope_to: "team:ops",
    decision: "allow" as const,
    schema_version: 1 as const,
  };
  const promoteEvent = {
    ...base,
    id: id(70),
    op: "promote" as const,
    item_id: SUCC,
    reason: "p",
    policy_id: "test/promotion/review",
  } as MemoryEvent;
  const retireEvent = {
    ...base,
    id: id(71),
    op: "retire" as const,
    item_id: id(5),
    reason: `superseded by ${SUCC}, its promotion to a semantic item in team:ops`,
    policy_id: "test/promotion/superseded",
  } as MemoryEvent;
  // The successor is no longer projected (erased or swept since).
  const view = { policy: testPolicy(), at: LATER, current: () => undefined };
  const shows = (viewer: Actor) => ({
    item_id: disclosedEvent(viewer, promoteEvent, view).item_id,
    reason: disclosedEvent(viewer, retireEvent, view).reason,
  });

  test("the promoter is shown the successor on both events, even when it may not read the target", () => {
    const kimElsewhere = person("kim", ["person:omar"]);
    expect(shows(kimElsewhere)).toEqual({ item_id: SUCC, reason: retireEvent.reason });
  });

  test("a successor no longer projected is withheld from a source member on both events, and shown to a target member", () => {
    expect(shows(person("omar"))).toEqual({
      item_id: null,
      reason: "superseded by its promotion to a semantic item in team:ops",
    });
    expect(shows(person("lin", ["person:omar", "team:ops"]))).toEqual({
      item_id: SUCC,
      reason: retireEvent.reason,
    });
  });
});

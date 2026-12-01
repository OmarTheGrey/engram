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
import { type Actor, offboard } from "../../src/plane.ts";
import type { MemoryEvent } from "../../src/schema.ts";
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
const neutral = (e: MemoryEvent, asked: string) => {
  const { id: _id, seq: _seq, ts: _ts, ...rest } = e;
  return JSON.parse(JSON.stringify(rest).replaceAll(asked, "<asked>"));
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

// The audience (card GV34; ADR 0073 decisions 13, 17 and 30): a guard whose
// answer someone else will see or hear names them, and admits an item only
// when the asker and every member of the audience may read it, judging
// clearance, in the item's category, at the lowest clearance among them for
// the guard's purpose. An item the audience excludes is out of the guard's
// reach, as a withheld or uncleared one is: not returned, not counted in
// `filtered`, so the answer is the same whether it exists or not. An empty
// audience, or one naming only the asker, is card GV1's guard byte for byte.
// The read event records the audience's size and a digest of its ids, never
// the ids. Through the real Plane on the fake adapter over SQLite, with the
// store's search, on the text index and over a retriever's candidates.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { DigestKeyring } from "../../../src/crypto/digest-key.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { appendEvent } from "../../../src/events.ts";
import { audienceAdmits } from "../../../src/oracle.ts";
import { batchStats } from "../../../src/plane/batch.ts";
import { GUARD_AUDIENCE_MAX, type GuardResult } from "../../../src/plane/guard.ts";
import { readCounts, readGuard } from "../../../src/plane/read-reason.ts";
import { type Actor, createPlane, InvalidCallError, type PlaneDeps } from "../../../src/plane.ts";
import { clearanceOf, clearedForAudience, lowestClearance } from "../../../src/policy/clearance.ts";
import type { MemoryItem, Policy, SensitivityLevel } from "../../../src/schema.ts";
import { UNINDEXED, useProjectionReads } from "../../helpers/projection.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const omar: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:platform", "team:payments", "team:payroll"],
  source: "user",
};
/** A team-level member of team:platform alone. */
const sara: Actor = { id: "person:sara", level: "team", memberships: ["team:platform"] };
/** A team-level member of team:platform and team:payments. */
const dana: Actor = {
  id: "person:dana",
  level: "team",
  memberships: ["team:platform", "team:payments"],
};
/** A member of nothing the seed holds. */
const lena: Actor = { id: "person:lena", level: "team", memberships: ["team:legal"] };

const EXPIRES = "2027-06-01T00:00:00Z";

/** The seed: what each reader reaches is in the comment beside it. */
function seedItems(): MemoryItem[] {
  return [
    // omar, sara, dana
    item(1, { scope: "team:platform", content: "the release freeze starts monday" }),
    // omar, dana
    item(2, { scope: "team:payments", content: "the release freeze for payments" }),
    // omar alone (a team-level reader reads no person scope)
    item(3, { scope: "person:omar", content: "omar's own release freeze notes" }),
    // omar, and sara by a live grant
    item(4, {
      scope: "person:omar",
      content: "omar's release freeze checklist for sara",
      grants: [{ to: sara.id, class: "semantic", mode: "read", expires: EXPIRES }],
    }),
    // omar; sara's grant names another class, so sara never reads it
    item(5, {
      scope: "person:omar",
      content: "omar's release freeze procedure",
      grants: [{ to: sara.id, class: "episodic", mode: "read", expires: EXPIRES }],
    }),
    // omar, sara, dana; outside its validity window at AT: filtered for each
    item(6, {
      scope: "team:platform",
      content: "the old release freeze plan",
      valid_to: "2026-10-10T00:00:00Z",
    }),
    // omar, dana; outside its validity window: filtered for omar, out of sara's reach
    item(7, {
      scope: "team:payments",
      content: "the old payments release freeze",
      valid_to: "2026-10-10T00:00:00Z",
    }),
  ];
}

type Env = {
  db: ReturnType<typeof openSqlite>;
  deps: PlaneDeps;
  plane: ReturnType<typeof createPlane>;
};

/** A plane over SQLite and the fake store, holding `items` planted in the store and the log. */
async function planted(
  items: readonly MemoryItem[],
  policy: Policy = testPolicy(),
  extra: Partial<PlaneDeps> = {},
): Promise<Env> {
  const db = openSqlite(":memory:");
  migrate(db);
  const adapter = createFakeAdapter();
  let n = 0;
  const deps: PlaneDeps = { db, adapter, policy, newId: () => id(900_000 + ++n), ...extra };
  for (const it of items) {
    await adapter.write(it);
    appendEvent(db, {
      id: id(800_000 + Number(it.id.slice(-6))),
      ts: "2026-10-02T00:00:00Z",
      op: "write",
      item_id: it.id,
      actor: it.owner,
      scope_from: null,
      scope_to: it.scope,
      decision: "allow",
      reason: "planted",
      policy_id: `${policy.id}/write/team`,
      item: it,
      schema_version: it.schema_version,
    });
  }
  return { db, deps, plane: createPlane(deps) };
}

const ids = (g: GuardResult) => g.items.map((i) => i.id);

/** What a reader is shown of a guard, but the event's seq and id (the log's length and its ids differ). */
const shown = (g: GuardResult) => ({
  items: ids(g),
  explanations: g.explanations,
  filtered: g.filtered,
  reason: g.event?.reason,
  item_ids: g.event?.item_ids,
  complete: g.complete,
  cut: g.cut,
});

describe("the audience narrows a guard to what every recipient may read (card GV34)", () => {
  test("an item the asker may read and an audience member may not is not admitted", async () => {
    const env = await planted(seedItems());
    const alone = await env.plane.guard(omar, { question: "release freeze", at: AT });
    expect(ids(alone).sort()).toEqual([id(1), id(2), id(3), id(4), id(5)]);
    // sara reads team:platform and item 4 by its grant.
    const withSara = await env.plane.guard(omar, {
      question: "release freeze",
      at: AT,
      audience: [sara],
    });
    expect(ids(withSara).sort()).toEqual([id(1), id(4)]);
    // dana reads both teams and no person scope.
    const withDana = await env.plane.guard(omar, {
      question: "release freeze",
      at: AT,
      audience: [dana],
    });
    expect(ids(withDana).sort()).toEqual([id(1), id(2)]);
    // Every member: the intersection.
    const both = await env.plane.guard(omar, {
      question: "release freeze",
      at: AT,
      audience: [sara, dana],
    });
    expect(ids(both)).toEqual([id(1)]);
    // A member who reads nothing here: nothing is admitted.
    const withLena = await env.plane.guard(omar, {
      question: "release freeze",
      at: AT,
      audience: [lena],
    });
    expect(ids(withLena)).toEqual([]);
    // Judged by the oracle's own reading (src/oracle.ts), never by the plane's.
    const audiences: [GuardResult, Actor[]][] = [
      [withSara, [sara]],
      [withDana, [dana]],
      [both, [sara, dana]],
      [withLena, [lena]],
    ];
    for (const [g, audience] of audiences)
      for (const it of g.items) {
        const whole = seedItems().find((i) => i.id === it.id) as MemoryItem;
        expect(audienceAdmits(testPolicy(), [omar, ...audience], whole, AT, undefined)).toBe(true);
      }
  });

  test("the audience only narrows: it never returns what the asker alone may not read", async () => {
    const env = await planted(seedItems());
    // sara asks with omar, who reads everything, in the audience.
    const alone = await env.plane.guard(sara, { question: "release freeze", at: AT });
    const withOmar = await env.plane.guard(sara, {
      question: "release freeze",
      at: AT,
      audience: [omar],
    });
    expect(ids(withOmar)).toEqual(ids(alone));
    expect(ids(withOmar).sort()).toEqual([id(1), id(4)]);
  });

  test("an item withheld from a member, which the asker owns, is not admitted", async () => {
    const env = await planted(seedItems());
    const before = await env.plane.guard(omar, {
      question: "checklist",
      at: AT,
      audience: [sara],
    });
    expect(ids(before)).toEqual([id(4)]);
    const set = await env.plane.withhold(
      omar,
      { item_id: id(4), until: "2027-01-01T00:00:00Z" },
      AT,
    );
    expect(set.event.decision, set.event.reason).toBe("allow");
    // omar still reads its own item; sara, in the audience, may not.
    expect(ids(await env.plane.guard(omar, { question: "checklist", at: AT }))).toEqual([id(4)]);
    expect(
      ids(await env.plane.guard(omar, { question: "checklist", at: AT, audience: [sara] })),
    ).toEqual([]);
  });

  test("an excluded item is out of reach: not counted in filtered, and the answer is the same without it", async () => {
    const full = await planted(seedItems());
    const g = await full.plane.guard(omar, {
      question: "release freeze",
      at: AT,
      audience: [sara],
    });
    // Item 6 is in every recipient's reach and outside its validity window:
    // filtered. Item 7 is out of sara's reach: not counted.
    expect(g.filtered).toBe(1);
    expect(readCounts(g.event as NonNullable<GuardResult["event"]>)?.filtered).toBe(1);
    // The same log without every item an audience member may not read.
    const kept = seedItems().filter((i) =>
      audienceAdmits(testPolicy(), [omar, sara], i, AT, undefined),
    );
    expect(kept.map((i) => i.id).sort()).toEqual([id(1), id(4), id(6)]);
    const without = await planted(kept);
    const h = await without.plane.guard(omar, {
      question: "release freeze",
      at: AT,
      audience: [sara],
    });
    expect(shown(h)).toEqual(shown(g));
  });

  test("on the text index and over a retriever's candidates, the same intersection", async () => {
    const env = await planted(seedItems(), testPolicy(), { retrieval: { pipeline: "index" } });
    const indexed = await env.plane.guard(omar, {
      question: "release freeze",
      at: AT,
      audience: [sara],
    });
    expect(ids(indexed).sort()).toEqual([id(1), id(4)]);
    expect(indexed.filtered).toBe(1);
    const plain = await planted(seedItems());
    const proposed = await plain.plane.guard(omar, {
      question: "release freeze",
      at: AT,
      candidates: [id(2), id(4), id(3), id(1), id(7)],
      audience: [sara],
    });
    expect(ids(proposed)).toEqual([id(4), id(1)]);
    expect(proposed.filtered).toBe(0);
  });

  // Cards GV34 and GV35 together: on the text index a question of common
  // words alone offers nothing, and an audience does not change that; over a
  // retriever's candidates the question is not matched, so the audience still narrows.
  test("a question with no indexed word returns nothing to an audience on the text index, and is recorded with it", async () => {
    const env = await planted(seedItems(), testPolicy(), { retrieval: { pipeline: "index" } });
    for (const question of ["why?", "do it", "\u{1f44d}"]) {
      const g = await env.plane.guard(omar, { question, at: AT, audience: [sara] });
      expect(ids(g), question).toEqual([]);
      expect([g.complete, g.cut, g.filtered], question).toEqual([true, null, 0]);
      expect(readGuard(g.event as never)?.audience?.size, question).toBe(1);
    }
    const over = await env.plane.guard(omar, {
      question: "why?",
      at: AT,
      audience: [sara],
      candidates: [id(2), id(4), id(1)],
    });
    expect(ids(over)).toEqual([id(4), id(1)]);
  });

  // Card GV53's early return and this card together: the oracle's own reach is
  // given as it is only when there is neither clearance nor an audience.
  test("over card GV3's oracle reads the audience still narrows, with no clearance in the policy", async () => {
    const env = await planted(seedItems());
    useProjectionReads(env.db, { reach: UNINDEXED.reach });
    const alone = await env.plane.guard(omar, { question: "release freeze", at: AT });
    expect(ids(alone).sort()).toEqual([id(1), id(2), id(3), id(4), id(5)]);
    const heard = await env.plane.guard(omar, {
      question: "release freeze",
      at: AT,
      audience: [sara],
    });
    expect(ids(heard).sort()).toEqual([id(1), id(4)]);
  });

  test("guards batched together (card GV6) are each held to their own audience", async () => {
    // The same asker and question, so nothing but the audience tells them apart.
    const env = await planted(seedItems());
    const deps: PlaneDeps = { ...env.deps, commit: { batch: { max_wait_ms: 5, max_size: 4 } } };
    const batched = createPlane(deps);
    const ask = { question: "release freeze", at: AT };
    const answers = await Promise.all([
      batched.guard(omar, ask),
      batched.guard(omar, { ...ask, audience: [sara] }),
      batched.guard(omar, { ...ask, audience: [dana] }),
      batched.guard(omar, { ...ask, audience: [sara, dana] }),
    ]);
    expect(batchStats(deps)).toMatchObject({ batches: 1, committed: 4 });
    expect(answers.map((g) => ids(g).sort())).toEqual([
      [id(1), id(2), id(3), id(4), id(5)],
      [id(1), id(4)],
      [id(1), id(2)],
      [id(1)],
    ]);
    expect(answers.map((g) => readGuard(g.event as never)?.audience?.size)).toEqual([
      undefined,
      1,
      1,
      2,
    ]);
  });

  test("an empty audience, or one naming only the asker, is the guard without one, byte for byte", async () => {
    const run = async (extra: Record<string, unknown>) => {
      const env = await planted(seedItems());
      const g = await env.plane.guard(omar, { question: "release freeze", at: AT, ...extra });
      const rows = env.db
        .prepare("SELECT rank, item_id, body FROM explanations ORDER BY read_id, rank")
        .all();
      return { g: { ...shown(g), id: g.event?.id, decision_id: g.decision_id }, rows };
    };
    const none = await run({});
    expect(none.g.reason?.includes("; audience")).toBe(false);
    expect(await run({ audience: [] })).toEqual(none);
    expect(await run({ audience: [omar] })).toEqual(none);
    expect(await run({ audience: [{ ...omar, memberships: ["person:omar"] }] })).toEqual(none);
  });

  test("the read event records the audience's size and a digest of its ids, never an id", async () => {
    const env = await planted(seedItems());
    const g = await env.plane.guard(omar, {
      question: "release freeze",
      at: AT,
      audience: [sara, dana],
    });
    const event = g.event as NonNullable<GuardResult["event"]>;
    const mark = readGuard(event);
    expect(mark?.audience?.size).toBe(2);
    expect(mark?.audience?.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(event.reason).toContain(`; audience 2 ${mark?.audience?.digest}`);
    const logged = env.plane.events().find((e) => e.id === event.id);
    for (const text of [event.reason, logged?.reason ?? ""])
      for (const a of [sara, dana]) {
        expect(text).not.toContain(a.id);
        expect(text).not.toContain(a.id.slice("person:".length));
      }
    // The digest is of the set of ids: the order and a repeat change nothing.
    const again = await env.plane.guard(omar, {
      question: "release freeze",
      at: AT,
      audience: [dana, sara, { ...dana, memberships: ["team:platform"] }],
    });
    expect(readGuard(again.event as NonNullable<GuardResult["event"]>)?.audience).toEqual(
      mark?.audience,
    );
    // Under the log's digest key it is keyed, so a reader of the log cannot
    // confirm a guessed audience by hashing guesses.
    const ring: DigestKeyring = {
      current: { id: "0a1b2c3d", key: new Uint8Array(32).fill(7) },
      earlier: [],
    };
    const keyed = await planted(seedItems(), testPolicy(), { digest: ring });
    const k = await keyed.plane.guard(omar, {
      question: "release freeze",
      at: AT,
      audience: [sara, dana],
    });
    const keyedMark = readGuard(k.event as NonNullable<GuardResult["event"]>);
    expect(keyedMark?.audience?.digest).toMatch(/^hmac-sha256:0a1b2c3d:[0-9a-f]{64}$/);
    expect(keyedMark?.audience?.size).toBe(2);
  });

  test("a malformed audience is refused before the log is touched", async () => {
    const env = await planted(seedItems());
    const before = env.plane.events().length;
    const tooMany = Array.from({ length: GUARD_AUDIENCE_MAX + 1 }, (_, n) => ({
      id: `person:p${n}`,
      level: "team" as const,
      memberships: ["team:platform"],
    }));
    for (const audience of [
      ["person:sara"],
      "person:sara",
      [{ id: "", level: "team", memberships: [] }],
      [{ ...sara, memberships: "team:platform" }],
      [{ ...sara, level: "boss" }],
      tooMany,
    ])
      await expect(
        env.plane.guard(omar, { question: "release freeze", at: AT, audience } as never),
        JSON.stringify(audience).slice(0, 60),
      ).rejects.toThrow(InvalidCallError);
    expect(env.plane.events().length).toBe(before);
  });

  test("the limit is on distinct ids: actors sharing an id are one, and 1,001 ids are refused", async () => {
    const env = await planted(seedItems());
    const people = (n: number): Actor[] =>
      Array.from({ length: n }, (_, i) => ({
        id: `person:p${i}`,
        level: "team",
        memberships: ["team:platform", "team:payments"],
      }));
    // A second actor for each id, its key naming one team, and a repeat of the first.
    const second = (a: Actor): Actor => ({ ...a, memberships: ["team:platform"] });
    const named = people(GUARD_AUDIENCE_MAX);
    const ask = { question: "release freeze", at: AT };
    const g = await env.plane.guard(omar, {
      ...ask,
      audience: [...named, ...named.map(second), ...named],
    });
    // Every actor of an id counts: the one naming one team keeps item 2 out.
    expect(ids(g)).toEqual([id(1)]);
    expect(readGuard(g.event as NonNullable<GuardResult["event"]>)?.audience?.size).toBe(
      GUARD_AUDIENCE_MAX,
    );
    await expect(
      env.plane.guard(omar, { ...ask, audience: people(GUARD_AUDIENCE_MAX + 1) }),
    ).rejects.toThrow(`${GUARD_AUDIENCE_MAX + 1} distinct actor ids`);
  });
});

describe("clearance at the lowest among the recipients (card GV34, ADR 0073 decision 30)", () => {
  const policy = testPolicy({
    purposes: { list: ["payroll"] },
    sensitivity: {
      categories: ["general", "pay", "health"],
      clearance: [
        { member: "team:payroll", reach: { general: "sensitive", pay: "sensitive" } },
        { reader: "person", reach: { general: "private", pay: "normal" } },
        { reader: "team", reach: { general: "private", pay: "private" } },
        { member: "team:payroll", purpose: "payroll", reach: { pay: "sensitive" } },
        { reader: "team", purpose: "payroll", reach: { pay: "normal" } },
      ],
    },
  });
  // Owned by rita, a third person, unless named: a clearance never keeps an
  // item from its owner.
  const labelled = (n: number, sensitivity: SensitivityLevel, category: string, over = {}) =>
    item(n, {
      scope: "team:platform",
      owner: "person:rita",
      content: `salary band note ${n}`,
      sensitivity,
      category,
      schema_version: 2,
      ...over,
    } as Partial<MemoryItem>);
  const items = [
    labelled(11, "normal", "pay"),
    labelled(12, "private", "pay"),
    labelled(13, "sensitive", "pay"),
    labelled(14, "normal", "health"),
    labelled(15, "private", "general"),
    // omar's own, above every other recipient's clearance in pay
    labelled(16, "sensitive", "pay", { owner: omar.id }),
    // sara's own: hers to read whatever her clearance, and omar's payroll membership reaches it
    labelled(17, "sensitive", "pay", { owner: sara.id }),
  ];

  test("lowestClearance and clearedForAudience, pure", () => {
    const asker = clearanceOf(policy, omar);
    const member = clearanceOf(policy, sara);
    expect(asker.get("pay")).toBe("sensitive");
    expect(member.get("pay")).toBe("private");
    const low = lowestClearance([asker, member]);
    expect(low.get("pay")).toBe("private");
    expect(low.get("general")).toBe("private");
    // A category one recipient's clearance does not name is reached at no level.
    expect(low.has("health")).toBe(false);
    const recipients = [omar, sara];
    const admits = (it: MemoryItem) => clearedForAudience(policy, recipients, it, undefined);
    expect(items.filter(admits).map((i) => i.id)).toEqual([id(11), id(12), id(15), id(17)]);
  });

  test("a guard with an audience admits an item only at the lowest clearance, in its category", async () => {
    const env = await planted(items, policy);
    const alone = await env.plane.guard(omar, { question: "salary band", at: AT });
    // omar (a member of team:payroll) reaches pay and general to sensitive,
    // health at no level.
    expect(ids(alone).sort()).toEqual([id(11), id(12), id(13), id(15), id(16), id(17)]);
    const withSara = await env.plane.guard(omar, {
      question: "salary band",
      at: AT,
      audience: [sara],
    });
    // sara (team) reaches pay to private; her own item 17 is hers to read;
    // omar's own item 16 is above her clearance.
    expect(ids(withSara).sort()).toEqual([id(11), id(12), id(15), id(17)]);
    // For a purpose, each recipient's clearance for it: sara's pay is normal.
    const payroll = await env.plane.guard(omar, {
      question: "salary band",
      at: AT,
      purpose: "payroll",
      audience: [sara],
    });
    expect(ids(payroll).sort()).toEqual([id(11), id(17)]);
    for (const g of [withSara, payroll])
      for (const it of g.items) {
        const whole = items.find((i) => i.id === it.id) as MemoryItem;
        expect(
          audienceAdmits(policy, [omar, sara], whole, AT, g === payroll ? "payroll" : undefined),
        ).toBe(true);
      }
    // The answer is the same on the log without what the audience may not read.
    const kept = items.filter((i) => audienceAdmits(policy, [omar, sara], i, AT, "payroll"));
    const without = await planted(kept, policy);
    expect(
      shown(
        await without.plane.guard(omar, {
          question: "salary band",
          at: AT,
          purpose: "payroll",
          audience: [sara],
        }),
      ),
    ).toEqual(shown(payroll));
  });
});

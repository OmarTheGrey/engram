// Card TW11's review (F1 to F3): the acts that name an item by id answer a
// withheld item exactly as an id the log never held, to a grantee (Sam) and
// to another member of the owner's scope (Hana) alike: a promotion, a
// refusal of a request, a procedure's admission, a grant change, a
// confirmation and its check, and the approval queue; a write under a
// withheld id answers as one by a writer the item is out of reach of. And a
// paused twin answers its ask from no scope at all, its shared ones included.
import { describe, expect, test } from "vitest";
import { currentItems } from "../../../src/events.ts";
import { admitProcedure } from "../../../src/plane/procedures.ts";
import { accessTime } from "../../../src/plane/read.ts";
import { type TwinAsk, twinEvidence, twinRefusal } from "../../../src/plane/twin.ts";
import type { Actor } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { visibleEvents } from "../../../src/visible.ts";
import { id, item } from "./helpers.ts";
import { dana, hana, sam, seeded, T2, TWIN } from "./withhold-workload.ts";

type World = Awaited<ReturnType<typeof seeded>>;
const EVENT = /01920000-0000-7000-8000-0000009\d{5}/g;

/** A value with the asked id named `<X>`, event ids numbered in order and seqs zeroed. */
function neutral(x: unknown, asked: string): unknown {
  const ids = new Map<string, string>();
  return JSON.parse(
    JSON.stringify(x, (_k, v) => (v instanceof Error ? { error: v.name, message: v.message } : v))
      .replaceAll(asked, "<X>")
      .replace(/"seq":\d+/g, '"seq":0')
      .replace(EVENT, (e) => {
        if (!ids.has(e)) ids.set(e, `<event ${ids.size}>`);
        return ids.get(e) as string;
      }),
  );
}

async function attempt(f: () => unknown): Promise<unknown> {
  try {
    return await f();
  } catch (e) {
    return { threw: (e as Error).name, message: (e as Error).message };
  }
}

/** Each act's answer and the events its actor may see after it. */
async function acts(w: World, who: Actor, X: string) {
  const out: Record<string, unknown> = {};
  const run = async (name: string, f: () => unknown) => {
    const head = w.plane.events().at(-1)?.seq ?? 0;
    const answer = await attempt(f);
    const items = new Map(currentItems(w.db).map((i) => [i.id, i]));
    const events = visibleEvents(who, w.plane.events(), {
      policy: w.policy,
      at: accessTime(w.db, T2),
      current: (i) => items.get(i),
    }).filter((e) => e.seq > head);
    out[name] = { answer, events };
  };
  await run("grants", () =>
    w.plane.changeGrants(
      who,
      X,
      {
        add: [
          { to: "person:zed", class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" },
        ],
      },
      T2,
    ),
  );
  await run("promote", () => w.plane.promote(who, X, "team:core", T2));
  await run("refuse", () => w.plane.refuse(who, X, "no", T2));
  await run("confirm", () => w.plane.confirm(who, X, T2));
  await run("checkConfirm", () => w.plane.checkConfirm(who, X, T2));
  await run("admitProcedure", () =>
    admitProcedure(w.deps, w.plane, who, X, "team:core", T2, { replay: {} as never }),
  );
  return out;
}

describe("card TW11's review: acts by id answer a withheld item as an unknown id", () => {
  for (const [name, who] of [
    ["a grantee (F1)", sam],
    ["a member of the owner's scope (F3)", hana],
  ] as const)
    test(`${name}: grant change, promotion, refusal, confirmation, its check and an admission`, async () => {
      const withheld = await seeded();
      await withheld.plane.withhold(dana, { item_id: id(1) }, T2);
      const missing = await seeded();
      await missing.plane.withhold(dana, { item_id: id(1) }, T2);
      const a = neutral(await acts(withheld, who, id(1)), id(1)) as Record<string, unknown>;
      const b = neutral(await acts(missing, who, id(99)), id(99)) as Record<string, unknown>;
      for (const k of Object.keys(a)) expect(a[k], k).toEqual(b[k]);
    });

  test("a write under a withheld id answers as one by a writer it is out of reach of (F3)", async () => {
    const withheld = await seeded();
    await withheld.plane.withhold(dana, { item_id: id(1) }, T2);
    const plain = await seeded();
    const outside: Actor = { ...hana, memberships: ["person:hana"] };
    const over = (n: number): MemoryItem =>
      ({
        ...item(n, { scope: "person:dana", owner: "person:dana", content: "an overwrite" }),
        version: 2,
      }) as MemoryItem;
    const a = await withheld.plane.write(hana, over(1), T2);
    const b = await plain.plane.write(outside, over(1), T2);
    expect(a.event.decision).toBe("deny");
    expect(neutral({ ...a, event: { ...a.event, id: 0 } }, id(1))).toEqual(
      neutral({ ...b, event: { ...b.event, id: 0 } }, id(1)),
    );
    expect(JSON.stringify(a)).not.toContain("an overwrite");
    // The person's item is as it was.
    expect((await withheld.plane.readById(dana, id(1), { at: T2 })).items[0]?.content).toBe(
      "Dana travels to Lisbon in May for the summit.",
    );
  });

  test("the approval queue lists a withheld candidate to no one but its owner (F3)", async () => {
    const routed: Policy = {
      ...TWIN,
      write: TWIN.write.map((r) => (r.scope === "person" ? { ...r, requires_review: true } : r)),
      approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 3600 }] },
    } as Policy;
    const w = await seeded(routed);
    const queued = async (who: Actor) => (await w.plane.approvals(who, T2)).map((r) => r.item_id);
    const before = await queued(hana);
    expect(before.length).toBeGreaterThan(0);
    const target = before[0] as string;
    await w.plane.withhold(dana, { item_id: target }, T2);
    expect(await queued(hana)).not.toContain(target);
    expect(await queued(dana)).toContain(target);
  });
});

describe("card TW11's review (F2): a paused twin answers from no scope", () => {
  const open: Policy = {
    ...TWIN,
    write: TWIN.write.map((r) => ({ ...r, requires_review: false })),
  } as Policy;

  function seen({ db, plane, policy }: World, asker: Actor, ask: TwinAsk, who: string) {
    const items = new Map(currentItems(db).map((i) => [i.id, i]));
    const events = visibleEvents(asker, plane.events(), {
      policy,
      at: accessTime(db, T2),
      current: (i) => items.get(i),
    });
    return neutral(
      { ask: JSON.parse(JSON.stringify(ask).replaceAll(who, "<person>")), events },
      "<no id>",
    );
  }

  test("with an active team item of the person's: evidence before, the refusal of no such person while paused", async () => {
    const paused = await seeded(open);
    const team = currentItems(paused.db).find((i) => i.id === id(5));
    expect(team?.status).toBe("active");
    const before = await twinEvidence(paused.plane, sam, dana.id, "core team ships Fridays", T2);
    expect(before.evidence.items.map((i) => i.item_id)).toContain(id(5));
    await paused.plane.pause(dana, T2);
    const asked = await twinEvidence(paused.plane, sam, dana.id, "core team ships Fridays", T2);
    expect(asked.evidence.outcome).toBe("refused");
    expect(asked.evidence.refusal).toBe(twinRefusal(dana.id, sam.id));
    // Equal, answer and events, to a world never paused where Sam had asked
    // the same before and now asks about a person the log never held.
    const plain = await seeded(open);
    await twinEvidence(plain.plane, sam, dana.id, "core team ships Fridays", T2);
    const nobody = await twinEvidence(
      plain.plane,
      sam,
      "person:nobody",
      "core team ships Fridays",
      T2,
    );
    expect(seen(paused, sam, asked, dana.id)).toEqual(seen(plain, sam, nobody, "person:nobody"));
    // A plain read of the shared scope is not the twin's: the team item stays.
    expect((await paused.plane.readById(sam, id(5), { at: T2 })).items).toHaveLength(1);
    // Resumed, the twin answers again.
    await paused.plane.resume(dana, T2);
    const back = await twinEvidence(paused.plane, sam, dana.id, "core team ships Fridays", T2);
    expect(back.evidence.items.map((i) => i.item_id)).toContain(id(5));
  });
});

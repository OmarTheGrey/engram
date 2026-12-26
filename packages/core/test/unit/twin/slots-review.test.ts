// Card TW7's review fix pass: the independent review's findings, each as a
// test through the real Plane under the twin profile with a fixed clock.
//
// 1. Two keyed writes on two handles of one log never leave two open facts
//    in a single-valued slot (both backends).
// 2. A waiting update cannot be accepted into an occupied slot by owner
//    acceptance; the person's own write retires the slot's pending proposals.
// 3. No future-dated fact but the person's own; the person's write closes
//    anything of the slot that is not her own confirmed statement.
// 4. An import actor's fact is the person's slot, and a proposal.
// 5. A guess plus a full stop is no correction; a correction records the
//    guess it corrected, in the profile and the export.
// 6. An unchanged value is a success with no event.
// 7. The review refusals say why, and what to do.
// 8. "superseded" counts only allowed closes.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { type Actor, InvalidCallError } from "../../../src/actor.ts";
import type { Db } from "../../../src/db/db.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { currentItems } from "../../../src/events.ts";
import { createPlane, type Plane, type PlaneDeps } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import type { MemoryItem } from "../../../src/schema.ts";
import { factOf } from "../../../src/twin/facets.ts";
import { readTwinProfile } from "../../../src/twin/profile.ts";
import {
  correctsOf,
  type FactWritten,
  outcomeOf,
  SLOT_ACCEPT_ID,
  SLOT_REVIEW_ID,
  writeFact,
} from "../../../src/twin/slots.ts";
import { forEachBackend } from "../../db/backends.ts";
import { seedFor } from "../../generators.ts";

const POLICY = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const ID = (n: number) => `01980000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const OCT = "2026-10-01T09:00:00Z";
const NOV = "2026-11-01T09:00:00Z";
const DEC = "2026-12-05T10:00:00Z";
const LATER = "2026-12-06T10:00:00Z";

const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const AGENT: Actor = { ...DANA, source: "model" };
const IMPORTER: Actor = { ...DANA, id: "import:person:dana", source: "import" };
const MEETINGS = (value: string) => ({ facet: "preferences" as const, key: "meetings", value });
const SKILLS = (value: string) => ({ facet: "expertise" as const, key: "work_skills", value });

function twin(): { plane: Plane; deps: PlaneDeps } {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const deps: PlaneDeps = {
    db,
    adapter: createFakeAdapter(),
    policy: POLICY,
    newId: () => ID(++n),
  };
  return { plane: createPlane(deps), deps };
}

const landed = (w: FactWritten) => {
  expect(w.event?.decision, w.event?.reason).toBe("allow");
  return w.item as MemoryItem;
};

/** The active facts of Dana's meetings slot whose window holds at `at`. */
function openIn(db: Db, at: string, key = "meetings"): MemoryItem[] {
  return currentItems(db).filter((i) => {
    const f = factOf(i);
    return (
      i.status === "active" &&
      f.ok &&
      f.fact.key === key &&
      i.scope === DANA.id &&
      i.valid_from <= at &&
      (i.valid_to === null || i.valid_to > at)
    );
  });
}

describe("1. two handles of one log", () => {
  forEachBackend((backend) => {
    const RUNS = Number(process.env.ENGRAM_SLOT_HANDLES_RUNS ?? backend.runs(150));
    const NAME = `${backend.name}: concurrent keyed writes on two handles leave one open fact`;
    test(NAME, async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.tuple(fc.constantFrom("a", "b", "c"), fc.boolean()), {
            minLength: 2,
            maxLength: 5,
          }),
          // How many ticks later than the other each handle's store answers
          // (the review of card GV21: with both alike, two ends of one fact
          // never met, and a store two ticks slower left two facts open).
          fc.tuple(fc.nat(4), fc.nat(4)),
          async (writes, late) => {
            const [one, two] = backend.pair();
            migrate(one);
            const store = createFakeAdapter();
            let n = 0;
            const deps = (db: Db, base: number, ticks: number): PlaneDeps => ({
              db,
              adapter: {
                ...store,
                write: async (item) => {
                  for (let k = 0; k < ticks; k++) await null;
                  return store.write(item);
                },
              },
              policy: POLICY,
              newId: () => ID(base + ++n),
            });
            const a = deps(one, 100_000, late[0]);
            const b = deps(two, 200_000, late[1]);
            createPlane(a);
            createPlane(b);
            try {
              // Every write at its own instant; the two handles at once.
              await Promise.all(
                writes.map((w, i) =>
                  writeFact(
                    w[1] ? a : b,
                    DANA,
                    { fact: MEETINGS(`${w[0]}${i}`) },
                    `2026-10-01T09:00:0${i}Z`,
                  ),
                ),
              );
              const last = openIn(one, LATER);
              expect(last.length, JSON.stringify(last.map((i) => i.id))).toBeLessThanOrEqual(1);
              // And at every instant a write started.
              for (let i = 0; i < writes.length; i++)
                expect(openIn(one, `2026-10-01T09:00:0${i}Z`).length).toBeLessThanOrEqual(1);
            } finally {
              one.close();
              two.close();
            }
          },
        ),
        { numRuns: RUNS, seed: seedFor(NAME) },
      );
    }, 600_000);
  });
});

describe("2. a waiting update is not accepted into an occupied slot", () => {
  test("owner acceptance of an update proposal is refused with the next step; the slot keeps one fact", async () => {
    const { plane, deps } = twin();
    const fact = landed(await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, OCT));
    const proposal = (await writeFact(deps, AGENT, { fact: MEETINGS("afternoons") }, NOV)).item;
    expect(proposal?.status).toBe("candidate");
    const accepted = await plane.promote(DANA, proposal?.id as string, DANA.id, DEC, {
      review: true,
    });
    expect(accepted.decision).toBe("deny");
    expect(accepted.event.policy_id).toBe(SLOT_ACCEPT_ID);
    expect(accepted.event.reason).toContain(fact.id);
    expect(accepted.event.reason).toContain(
      "writes the new value, or confirms this guess as theirs",
    );
    expect(openIn(deps.db, LATER).map((i) => i.id)).toEqual([fact.id]);
  });

  test("an append proposal for a list slot is accepted and lands beside", async () => {
    const { plane, deps } = twin();
    const ts = landed(await writeFact(deps, DANA, { fact: SKILLS("TypeScript") }, OCT));
    const held = await plane.write(
      AGENT,
      {
        id: ID(9002),
        class: "semantic",
        scope: DANA.id,
        owner: DANA.id,
        content: SKILLS("Rust"),
        provenance: { kind: "model", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
        confidence: 0.9,
        valid_from: NOV,
        valid_to: null,
        ttl: null,
        grants: [],
        version: 1,
        lineage: [],
        status: "candidate",
        store_ref: null,
        schema_version: 1,
      } as MemoryItem,
      NOV,
    );
    expect(held.item?.status).toBe("candidate");
    const accepted = await plane.promote(DANA, ID(9002), DANA.id, DEC, { review: true });
    expect(accepted.decision, accepted.event.reason).toBe("allow");
    expect(
      openIn(deps.db, LATER, "work_skills")
        .map((i) => i.id)
        .sort(),
    ).toEqual([ts.id, ID(9002)].sort());
  });

  test("the person's own write of the slot retires its pending proposals, saying the person answered", async () => {
    const { deps } = twin();
    landed(await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, OCT));
    const proposal = (await writeFact(deps, AGENT, { fact: MEETINGS("afternoons") }, NOV)).item;
    const w = await writeFact(deps, DANA, { fact: MEETINGS("evenings") }, DEC);
    expect(w.outcome).toBe("superseded");
    expect(w.answered.map((r) => [r.item_id, r.event.decision])).toEqual([[proposal?.id, "allow"]]);
    expect(w.answered[0]?.event.reason).toContain("answered");
    const now = currentItems(deps.db).find((i) => i.id === proposal?.id);
    expect(now?.status).toBe("retired");
    expect(now?.provenance.kind).toBe("model");
  });
});

describe("3. future-dated facts", () => {
  test("a fact by anyone but the person's own user-sourced act may not start in the future", async () => {
    const { plane, deps } = twin();
    const before = plane.events().length;
    await expect(
      writeFact(deps, AGENT, { fact: MEETINGS("later"), valid_from: LATER }, DEC),
    ).rejects.toBeInstanceOf(InvalidCallError);
    expect(plane.events().length).toBe(before);
  });

  test("the person's write closes a later-starting guess that a plain write planted", async () => {
    const { plane, deps } = twin();
    const planted = await plane.write(
      AGENT,
      {
        id: ID(9001),
        class: "semantic",
        scope: DANA.id,
        owner: DANA.id,
        content: MEETINGS("never on fridays"),
        provenance: { kind: "model", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
        confidence: 0.9,
        valid_from: LATER,
        valid_to: null,
        ttl: null,
        grants: [],
        version: 1,
        lineage: [],
        status: "active",
        store_ref: null,
        schema_version: 1,
      } as MemoryItem,
      OCT,
    );
    expect(planted.event.decision).toBe("allow");
    const w = await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, NOV);
    expect(w.outcome).toBe("superseded");
    expect(w.closes.map((c) => [c.item_id, c.event.decision])).toEqual([[ID(9001), "allow"]]);
    expect(openIn(deps.db, "2026-12-07T00:00:00Z").map((i) => i.id)).toEqual([w.item?.id]);
  });
});

describe("4. an import actor writes the person's slot", () => {
  test("its fact is owned by the person, and for an occupied slot it is a proposal", async () => {
    const { deps } = twin();
    const fact = landed(await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, OCT));
    const w = await writeFact(deps, IMPORTER, { fact: MEETINGS("afternoons") }, NOV);
    expect(w.slot.person).toBe(DANA.id);
    expect(w.outcome).toBe("proposed");
    expect(w.item?.owner).toBe(DANA.id);
    expect(w.proposal.replaces.map((r) => r.item_id)).toEqual([fact.id]);
  });

  test("an actor that is neither a person nor an import actor is refused", async () => {
    const { deps } = twin();
    const role: Actor = {
      id: "role:lead",
      level: "role",
      memberships: ["role:lead"],
      source: "user",
    };
    await expect(
      writeFact(deps, role, { fact: MEETINGS("x"), scope: "role:lead" }, OCT),
    ).rejects.toBeInstanceOf(InvalidCallError);
  });
});

describe("5. a guess and its correction", () => {
  test("the guess with a full stop and a capital is no correction: unchanged, the guess named", async () => {
    const { plane, deps } = twin();
    const guess = landed(
      await writeFact(deps, AGENT, { fact: MEETINGS("no meetings before ten") }, OCT),
    );
    const before = plane.events().length;
    const w = await writeFact(deps, DANA, { fact: MEETINGS("No meetings  before ten.") }, NOV);
    expect(w.outcome).toBe("unchanged");
    expect(w.event).toBeNull();
    expect(w.message).toContain(guess.id);
    expect(w.message).toContain("twin's guess");
    expect(w.message).toContain("card TW8");
    expect(plane.events().length).toBe(before);
  });

  test("a correction records the guess it corrected, in the item, the profile and the export", async () => {
    const { plane, deps } = twin();
    const guess = landed(
      await writeFact(deps, AGENT, { fact: MEETINGS("no meetings before ten") }, OCT),
    );
    const w = await writeFact(deps, DANA, { fact: MEETINGS("no meetings before eleven") }, NOV);
    const fact = landed(w);
    expect(correctsOf(fact.provenance.ref)).toEqual([guess.id]);
    expect(w.event?.reason).toContain(`corrects the twin's guess ${guess.id}`);
    const { profile } = await readTwinProfile(plane, DANA, DANA.id, { at: DEC });
    expect(profile.facets.preferences.confirmed.map((e) => [e.item_id, e.corrects])).toEqual([
      [fact.id, [guess.id]],
    ]);
    const exported = await plane.export(DANA, DEC);
    const row = exported.rows.find((r) => r.item.id === fact.id);
    expect(row?.portability).toBe("provided");
    expect(row?.portability_reason).toContain(`corrected from the twin's guess ${guess.id}`);
  });
});

describe("6. an unchanged value is a success", () => {
  test("the person's own fact holds it: no event, a message naming the fact, not a guess", async () => {
    const { plane, deps } = twin();
    const fact = landed(await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, OCT));
    const before = plane.events().length;
    const w = await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, NOV);
    expect(w.outcome).toBe("unchanged");
    expect(w.event).toBeNull();
    expect(w.message).toContain(fact.id);
    expect(w.message).not.toContain("guess");
    expect(plane.events().length).toBe(before);
  });
});

describe("7. a refused keyed write says why and what to do", () => {
  test("a second write at the same instant", async () => {
    const { deps } = twin();
    landed(await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, OCT));
    const w = await writeFact(deps, DANA, { fact: MEETINGS("afternoons") }, OCT);
    expect(w.outcome).toBe("review");
    expect(w.event?.policy_id).toBe(SLOT_REVIEW_ID);
    expect(w.event?.reason).toContain("same instant");
    expect(w.event?.reason).toContain("write again");
  });

  test("a backdated write behind the person's own later fact", async () => {
    const { deps } = twin();
    landed(await writeFact(deps, DANA, { fact: MEETINGS("mornings") }, NOV));
    const w = await writeFact(deps, DANA, { fact: MEETINGS("afternoons"), valid_from: OCT }, DEC);
    expect(w.outcome).toBe("review");
    expect(w.event?.reason).toContain("backdated");
    expect(w.event?.reason).toContain("valid_from after");
  });
});

describe("8. superseded counts allowed closes only", () => {
  test("with every close refused the outcome is appended", () => {
    expect(outcomeOf({ landed: "active", proposed: false, allowedCloses: 0 })).toBe("appended");
    expect(outcomeOf({ landed: "active", proposed: false, allowedCloses: 1 })).toBe("superseded");
    expect(outcomeOf({ landed: "candidate", proposed: true, allowedCloses: 0 })).toBe("proposed");
    expect(outcomeOf({ landed: "candidate", proposed: false, allowedCloses: 0 })).toBe("held");
  });
});

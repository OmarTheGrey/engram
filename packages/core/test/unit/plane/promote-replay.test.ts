// Card D3 on the real Plane: a procedural candidate becomes active through
// Plane.promote only with a replay, from which the plane derives the
// validation record itself (distill/validate.ts); the event's reason carries
// the counts and the replay's sha256; a replay below replay_k of replay_n
// leaves it a candidate with one deny event. The replay is bound to the item
// (its id and content hash) and its induction tasks to the item's own distill
// ref, read through the injected session index: a replay of another item, or
// one whose split is not the ref's, is refused with one deny event under its
// own rule. A malformed replay is refused before the log is touched; an
// agent presenting a replay is refused.
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import { strictContentHash } from "../../../src/content-hash.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { openSqlite } from "../../../src/db/sqlite.ts";
import { PERSON_CONTENT_ID } from "../../../src/distill/person-content.ts";
import {
  REPLAY_SEEDS,
  REPLAY_THRESHOLD,
  type ReplayEvidence,
  replayDigest,
} from "../../../src/distill/validate.ts";
import { currentItems, itemsInScope } from "../../../src/events.ts";
import { itemById } from "../../../src/items.ts";
import { promotionPermitted } from "../../../src/oracle.ts";
import { type Actor, createPlane, InvalidCallError } from "../../../src/plane.ts";
import {
  PROMOTE_NO_EVIDENCE_ID,
  PROMOTE_REPLAY_ITEM_ID,
  PROMOTE_REPLAY_SPLIT_ID,
  PROMOTE_VALIDATION_SOURCE_ID,
} from "../../../src/policy/promotion.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const SCOPES = ["person:omar", "team:platform", "org"];
/** The operator who ran the replay: the candidate's owner, user-sourced. */
const omar: Actor = { id: "person:omar", level: "person", memberships: SCOPES, source: "user" };
/** The distiller that wrote the candidate, acting for omar with source model. */
const distiller: Actor = { ...omar, source: "model" };

const POLICY = testPolicy({
  write: testPolicy().write.map((r) =>
    r.scope === "person" ? { ...r, confidence_floor: 0, forbidden_classes: [] } : r,
  ),
});

/** Card D1's index, as the runner injects it: session id to task id. */
const SESSIONS = new Map([
  ["s1", "t1"],
  ["s2", "t2"],
]);

const CONTENT = { body: "Look the order up before changing it.", tools: ["get_order"] };

const skill = (ref = "distill:awm:s1,s2") =>
  ({
    ...item(1, { kind: "model" }),
    class: "procedural",
    scope: "person:omar",
    status: "candidate",
    content: CONTENT,
    provenance: { ...item(1).provenance, kind: "model", ref },
  }) as MemoryItem;

/** Five held-out tasks, `passes` passing with the candidate and `base` without it. */
const replay = (
  passes: number,
  base: number,
  over: Partial<ReplayEvidence> = {},
): ReplayEvidence => ({
  item_id: id(1),
  content_hash: strictContentHash(CONTENT),
  induced_from: ["t1", "t2"],
  threshold: REPLAY_THRESHOLD,
  outcomes: ["t3", "t4", "t5", "t6", "t7"].flatMap((task, i) =>
    REPLAY_SEEDS.map((seed) => ({
      task,
      seed,
      without: i < base ? 1 : 0,
      with: i < passes ? 1 : 0,
    })),
  ),
  ...over,
});

async function withCandidate(
  ref?: string,
  sessions: ReadonlyMap<string, string> | null = SESSIONS,
) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const plane = createPlane({
    db,
    adapter: createFakeAdapter(),
    policy: POLICY,
    newId: () => id(900_000 + ++n),
    ...(sessions === null ? {} : { distillTasks: sessions }),
  });
  const written = await plane.write(distiller, skill(ref), AT);
  expect(written.event.decision).toBe("allow");
  expect(itemById(db, id(1))?.status).toBe("candidate");
  return { plane, db };
}

describe("acceptance (card D3): replay admission through Plane.promote", () => {
  test("a replay at replay_k of replay_n makes the candidate active, the counts and its sha256 in the reason", async () => {
    const { plane, db } = await withCandidate();
    const presented = replay(4, 2);
    const result = await plane.promote(omar, id(1), "person:omar", AT, { replay: presented });
    expect(result.decision).toBe("allow");
    expect(result.event).toMatchObject({ op: "promote", policy_id: "test/promotion/procedural" });
    expect(result.event.reason).toContain(
      "the validation record 4 of 5 held-out tasks pass with the procedure (a mean reward of at least 2/3 over the seeds, and no lower than without it; 2 of 5 reach 2/3 without it) meets 4 of 5",
    );
    expect(result.event.reason).toContain(`replay ${replayDigest(presented)}`);
    expect(itemById(db, id(1))).toMatchObject({ status: "active", version: 2 });
  });

  test("a replay below it leaves the candidate a candidate, with one deny event", async () => {
    const { plane, db } = await withCandidate();
    const before = plane.events().length;
    const presented = replay(3, 4);
    const result = await plane.promote(omar, id(1), "person:omar", AT, { replay: presented });
    expect(result).toMatchObject({ decision: "deny", item: null });
    expect(result.event.policy_id).toBe(PROMOTE_NO_EVIDENCE_ID);
    expect(result.event.reason).toBe(
      `not promoted: the validation record 3 of 5 held-out tasks pass with the procedure (a mean reward of at least 2/3 over the seeds, and no lower than without it; 4 of 5 reach 2/3 without it) does not meet 4 of 5; replay ${replayDigest(presented)}`,
    );
    expect(plane.events().length).toBe(before + 1);
    expect(itemById(db, id(1))?.status).toBe("candidate");
  });

  test("a replay naming a task the candidate was induced from is one deny event", async () => {
    const { plane, db } = await withCandidate();
    const before = plane.events().length;
    const leaked = replay(5, 0, { induced_from: ["t1", "t2", "t4"] });
    const result = await plane.promote(omar, id(1), "person:omar", AT, { replay: leaked });
    expect(result).toMatchObject({ decision: "deny", item: null });
    expect(result.event.policy_id).toBe(PROMOTE_REPLAY_SPLIT_ID);
    expect(result.event.reason).toContain("t4");
    expect(plane.events().length).toBe(before + 1);
    expect(itemById(db, id(1))?.status).toBe("candidate");
  });

  test("an empty induced_from against a ref naming t1, with t1 replayed, is refused", async () => {
    const { plane, db } = await withCandidate("distill:rule:s1");
    const hidden = replay(5, 0, {
      induced_from: [],
      outcomes: ["t1", "t3", "t4", "t5", "t6"].flatMap((task) =>
        REPLAY_SEEDS.map((seed) => ({ task, seed, without: 0, with: 1 })),
      ),
    });
    const result = await plane.promote(omar, id(1), "person:omar", AT, { replay: hidden });
    expect(result.event.policy_id).toBe(PROMOTE_REPLAY_SPLIT_ID);
    expect(itemById(db, id(1))?.status).toBe("candidate");
  });

  test("a replay of other than replay_n held-out tasks is one deny event (D3-1)", async () => {
    const { plane, db } = await withCandidate();
    const five = replay(5, 0);
    const result = await plane.promote(omar, id(1), "person:omar", AT, {
      replay: { ...five, outcomes: five.outcomes.filter((o) => o.task !== "t7") },
    });
    expect(result.event.policy_id).toBe(PROMOTE_REPLAY_SPLIT_ID);
    expect(result.event.reason).toContain("replay_n is 5");
    expect(itemById(db, id(1))?.status).toBe("candidate");
  });

  test("a replay naming a threshold other than the registered 2/3 is refused before the log (D3-2)", async () => {
    const { plane } = await withCandidate();
    const before = plane.events().length;
    await expect(
      plane.promote(omar, id(1), "person:omar", AT, { replay: { ...replay(5, 0), threshold: 1 } }),
    ).rejects.toThrow("registered 2/3");
    expect(plane.events().length).toBe(before);
  });

  test.each([
    ["one seed", (seed: number) => (seed === 1 ? [1] : [])],
    ["seeds 4, 7 and 9", (seed: number) => [seed === 1 ? 4 : seed === 2 ? 7 : 9]],
  ])(
    "a replay on %s is refused before the log: the registered seeds are 1, 2, 3 (D3-13)",
    async (_, to) => {
      const { plane, db } = await withCandidate();
      const before = plane.events().length;
      const five = replay(5, 0);
      const outcomes = five.outcomes.flatMap((o) => to(o.seed).map((seed) => ({ ...o, seed })));
      await expect(
        plane.promote(omar, id(1), "person:omar", AT, { replay: { ...five, outcomes } }),
      ).rejects.toThrow("not the registered seeds 1, 2, 3");
      expect(plane.events().length).toBe(before);
      expect(itemById(db, id(1))?.status).toBe("candidate");
    },
  );

  test("a replay presented for another item is refused", async () => {
    const { plane, db } = await withCandidate();
    const other = replay(5, 0, { item_id: id(2) });
    const result = await plane.promote(omar, id(1), "person:omar", AT, { replay: other });
    expect(result.event.policy_id).toBe(PROMOTE_REPLAY_ITEM_ID);
    expect(itemById(db, id(1))?.status).toBe("candidate");
  });

  test("without a session index the plane cannot check a distill ref, and refuses", async () => {
    const { plane, db } = await withCandidate(undefined, null);
    const result = await plane.promote(omar, id(1), "person:omar", AT, { replay: replay(5, 0) });
    expect(result.event.policy_id).toBe(PROMOTE_REPLAY_SPLIT_ID);
    expect(result.event.reason).toContain("no session index");
    expect(itemById(db, id(1))?.status).toBe("candidate");
  });

  test("a malformed replay is refused before the log", async () => {
    const { plane } = await withCandidate();
    const before = plane.events().length;
    const twice = replay(5, 0);
    const bad = {
      ...twice,
      outcomes: [...twice.outcomes, { task: "t3", seed: 1, without: 0, with: 2 }],
    };
    await expect(plane.promote(omar, id(1), "person:omar", AT, { replay: bad })).rejects.toThrow(
      InvalidCallError,
    );
    expect(plane.events().length).toBe(before);
  });

  test("the agent that wrote the candidate cannot present its replay", async () => {
    const { plane, db } = await withCandidate();
    const result = await plane.promote(distiller, id(1), "person:omar", AT, {
      replay: replay(5, 0),
    });
    expect(result).toMatchObject({ decision: "deny", item: null });
    expect(result.event.policy_id).toBe(PROMOTE_VALIDATION_SOURCE_ID);
    expect(itemById(db, id(1))?.status).toBe("candidate");
  });

  test("a review never stands in for the replay", async () => {
    const { plane, db } = await withCandidate();
    const sara: Actor = { ...omar, id: "person:sara" };
    const result = await plane.promote(sara, id(1), "person:omar", AT, { review: true });
    expect(result.event.policy_id).toBe(PROMOTE_NO_EVIDENCE_ID);
    expect(itemById(db, id(1))?.status).toBe("candidate");
  });
});

// Card TW42: under procedures.person_content, a candidate holding an item of
// its person scope at or above the threshold is refused at admission with
// one deny event under its own rule; below it, or with the option absent,
// admission is exactly as above.
describe("acceptance (card TW42): person content held out at admission", () => {
  const NOTE = "Look the order up before changing it, then tell Dana";
  const on = (threshold: number): Policy => ({
    ...POLICY,
    procedures: { person_content: { threshold } },
  });

  async function admit(policy: Policy, note: string) {
    const db = openSqlite(":memory:");
    migrate(db);
    let n = 0;
    const plane = createPlane({
      db,
      adapter: createFakeAdapter(),
      policy,
      newId: () => id(900_000 + ++n),
      distillTasks: SESSIONS,
    });
    const own = { ...item(2), scope: "person:omar", content: note } as MemoryItem;
    expect((await plane.write(omar, own, AT)).event.decision).toBe("allow");
    expect((await plane.write(distiller, skill(), AT)).event.decision).toBe("allow");
    const prior = plane.events();
    const before = prior.length;
    const result = await plane.promote(omar, id(1), "person:omar", AT, { replay: replay(4, 2) });
    // Invariant 2's oracle judges the same promotion over the log before it.
    const permitted = promotionPermitted(policy, omar, id(1), "person:omar", prior, false, AT, {
      replay: replay(4, 2),
      sessions: SESSIONS,
    });
    return { result, db, plane, added: plane.events().length - before, permitted };
  }

  test("above the threshold: one deny event naming the threshold and the count, the candidate unchanged", async () => {
    const { result, db, added, permitted } = await admit(on(0.5), NOTE);
    expect(permitted).toBe(false);
    expect(result).toMatchObject({ decision: "deny", item: null });
    expect(added).toBe(1);
    expect(result.event).toMatchObject({ op: "promote", policy_id: PERSON_CONTENT_ID });
    expect(result.event.reason).toBe(
      `not admitted: the procedure holds 1 of the 1 other item of person:omar it was compared with at or above the threshold 0.5 (procedures.person_content: the share of an item's word trigrams, read with case, width, look-alike letters, accents, invisible characters and punctuation folded, that the procedure also holds); it stays a candidate, unchanged; replay ${replayDigest(replay(4, 2))}`,
    );
    expect(result.event.reason).not.toContain("Dana");
    expect(itemById(db, id(1))).toMatchObject({
      status: "candidate",
      version: 1,
      content: CONTENT,
    });
  });

  test("below the threshold, and with the option absent, admission is today's, event for event", async () => {
    const below = await admit(on(1), NOTE);
    const absent = await admit(POLICY, NOTE);
    expect(below.result.decision).toBe("allow");
    expect([below.permitted, absent.permitted]).toEqual([true, true]);
    expect(below.result.events).toEqual(absent.result.events);
    expect(absent.result.event.policy_id).toBe("test/promotion/procedural");
    expect(itemById(absent.db, id(1))).toMatchObject({ status: "active", version: 2 });
  });

  test("a laundered copy (upper case, zero-width spaces, look-alike letters) is held as the plain one is", async () => {
    const laundered = NOTE.toUpperCase().replaceAll(" ", " \u200b").replaceAll("O", "\u041e");
    const { result, permitted } = await admit(on(0.5), laundered);
    expect(result.event.policy_id).toBe(PERSON_CONTENT_ID);
    expect(permitted).toBe(false);
  });

  // The admission reads the person scope's items by its scope (card TW42's
  // review fix pass): the same items the whole projection holds there, an
  // item promoted out of the scope gone and one promoted into it present.
  test("itemsInScope gives each scope's items as the whole projection does", async () => {
    const { plane, db } = await admit(on(0.5), NOTE);
    const moved = {
      ...item(3),
      scope: "person:omar",
      content: "A fact for the team.",
    } as MemoryItem;
    expect((await plane.write(omar, moved, AT)).event.decision).toBe("allow");
    const sam: Actor = { ...omar, id: "person:sam" };
    const p = await plane.promote(sam, id(3), "team:platform", AT, { review: true });
    expect(p.event.decision, p.event.reason).toBe("allow");
    // A widening writes the item into the target and retires the source's version.
    expect(itemById(db, id(3))?.status).toBe("retired");
    for (const scope of SCOPES)
      expect(itemsInScope(db, scope), scope).toEqual(
        currentItems(db).filter((i) => i.scope === scope),
      );
    expect(itemsInScope(db, "team:platform").map((i) => i.content)).toEqual([
      "A fact for the team.",
    ]);
  });
});

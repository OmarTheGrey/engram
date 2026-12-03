// Card E8.10: the diff between two snapshots of a scope (src/diff.ts). Over a
// known history written through the plane: an item kept, one rewritten, one
// retired, one whose validity window ends and one whose window begins between
// the points, one added, one valid only between them, and one in a scope the
// viewer may not read; then an erasure, whose replayed copies are redacted.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { type Actor, InvalidCallError } from "../../src/actor.ts";
import { changedFields, type DiffPoint, diffRefusal, scopeDiff } from "../../src/diff.ts";
import { allEvents, currentItems, lastSeq } from "../../src/events.ts";
import { REDACTED } from "../../src/log/redact.ts";
import { offboard } from "../../src/plane/offboard.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import type { MemoryItem } from "../../src/schema.ts";
import { MOVED_OUT_ID, visibleEvents } from "../../src/visible.ts";
import { fresh, id, item, testPolicy } from "./plane/helpers.ts";

const omar: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["person:omar", "team:platform"],
  source: "user",
};
/** A member of team:platform who reads as team: the matrix lets team read team. */
const ops: Actor = {
  id: "team:ops",
  level: "team",
  memberships: ["team:platform"],
  source: "user",
};
/** Not a member of team:platform; holds a live grant on one of its items. */
const eve: Actor = {
  id: "person:eve",
  level: "person",
  memberships: ["person:eve"],
  source: "user",
};

const T1 = "2026-10-10T09:00:00Z";
const A = "2026-10-15T00:00:00Z";
const T2 = "2026-10-16T09:00:00Z";
const B = "2026-10-25T00:00:00Z";
const NOW = "2026-10-26T00:00:00Z";

/** The known history; returns the plane and the seq of the last event written before A. */
async function history() {
  const env = fresh();
  const write = async (it: MemoryItem, at: string, as: Actor = omar) => {
    const { event } = await env.plane.write(as, it, at);
    expect(event.decision, `${it.id} v${it.version}: ${event.reason}`).toBe("allow");
  };
  await write(item(1, { content: "kept as it is" }), T1);
  await write(item(2, { content: "the freeze starts Friday" }), T1);
  await write(item(3, { content: "the old runbook" }), T1);
  await write(item(4, { content: "valid until the 20th", valid_to: "2026-10-20T00:00:00Z" }), T1);
  await write(item(5, { content: "valid from the 22nd", valid_from: "2026-10-22T00:00:00Z" }), T1);
  await write(
    item(6, {
      content: "valid only between the points",
      valid_from: "2026-10-16T00:00:00Z",
      valid_to: "2026-10-18T00:00:00Z",
    }),
    T1,
  );
  await write(
    item(7, {
      scope: "team:secret",
      content: "a team the viewer is not in",
      owner: "person:omar",
    }),
    T1,
    { ...omar, memberships: [...omar.memberships, "team:secret"] },
  );
  await write(
    item(8, {
      content: "granted to eve",
      grants: [
        { to: "person:eve", class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" },
      ],
    }),
    T1,
  );
  const beforeA = lastSeq(env.db);
  await write(item(2, { content: "the freeze starts Monday", version: 2 }), T2);
  await write(item(3, { content: "the old runbook", version: 2, status: "retired" }), T2);
  await write(item(9, { content: "a new note" }), T2);
  // In another scope the viewer reads: never in team:platform's diff (review finding E8.10-3).
  await write(item(10, { scope: "person:omar", content: "omar's own note" }), T2);
  return { ...env, beforeA };
}

const diff = (env: Awaited<ReturnType<typeof history>>, actor: Actor, q: object) =>
  scopeDiff(env.db, env.policy, actor, { scope: "team:platform", ...q }, NOW);

const kinds = (d: ReturnType<typeof scopeDiff>) =>
  d.entries.map((e) => [e.change, e.item_id, e.cause, e.withheld]);

describe("scopeDiff over a known history (card E8.10)", () => {
  test("counts the added, removed and changed items between two times, each with its cause", async () => {
    const env = await history();
    const d = diff(env, omar, { from: { at: A }, to: { at: B } });
    expect(d.answered).toBe(true);
    expect(d.counts).toEqual({ added: 2, removed: 2, changed: 1, unchanged: 2 });
    expect(kinds(d)).toEqual([
      ["added", id(5), "outside-validity", []],
      ["added", id(9), "absent", []],
      ["removed", id(3), "not-active", ["before"]],
      ["removed", id(4), "outside-validity", ["before"]],
      ["changed", id(2), null, []],
    ]);
    expect(d.from).toMatchObject({ point: { at: A }, at: A, items: 5, seq: env.beforeA });
    expect(d.to).toMatchObject({ point: { at: B }, at: B, items: 5 });
  });

  test("a changed item shows both versions and the fields that differ", async () => {
    const env = await history();
    const d = diff(env, omar, { from: { at: A }, to: { at: B } });
    const changed = d.entries.find((e) => e.change === "changed");
    expect(changed?.fields).toEqual(["content", "version"]);
    expect(changed?.before?.content).toBe("the freeze starts Friday");
    expect(changed?.after?.content).toBe("the freeze starts Monday");
  });

  test("a removed item's version closed now is withheld: its id and cause only, never its content", async () => {
    const env = await history();
    const d = diff(env, omar, { from: { at: A }, to: { at: B } });
    const removed = d.entries.filter((e) => e.change === "removed");
    expect(removed.map((e) => [e.before, e.after])).toEqual([
      [null, null],
      [null, null],
    ]);
    const text = JSON.stringify(d);
    expect(text).not.toContain("the old runbook");
    expect(text).not.toContain("valid until the 20th");
  });

  test("an item the viewer cannot read at either point appears in no entry and no count", async () => {
    const env = await history();
    const d = diff(env, omar, { from: { at: A }, to: { at: B } });
    const ids = d.entries.map((e) => e.item_id);
    // Valid only between the points; in a scope the viewer may not read; kept unchanged.
    expect(ids).not.toContain(id(6));
    expect(ids).not.toContain(id(7));
    const text = JSON.stringify(d);
    expect(text).not.toContain("valid only between the points");
    expect(text).not.toContain("a team the viewer is not in");
    expect(text).not.toContain(id(7));
    // In the viewer's own person scope, which it reads: not this scope's (finding E8.10-3).
    expect(ids).not.toContain(id(10));
    expect(text).not.toContain("omar's own note");
    expect(d.to?.items).toBe(5);
    // Inside its window, the same item is added and then removed.
    const mid = diff(env, omar, { from: { at: A }, to: { at: "2026-10-17T00:00:00Z" } });
    expect(mid.entries.filter((e) => e.item_id === id(6)).map((e) => e.change)).toEqual(["added"]);
  });

  test("validity windows are judged at each side's time", async () => {
    const env = await history();
    // Both points before the 20th: item 4 is in both and unchanged; item 5 in neither.
    const early = diff(env, omar, { from: { at: A }, to: { at: "2026-10-17T00:00:00Z" } });
    expect(early.entries.map((e) => e.item_id)).not.toContain(id(4));
    expect(early.entries.map((e) => e.item_id)).not.toContain(id(5));
    // From the 21st to the 23rd: 4 is gone at both, 5 begins between them.
    const late = diff(env, omar, {
      from: { at: "2026-10-21T00:00:00Z" },
      to: { at: "2026-10-23T00:00:00Z" },
    });
    expect(kinds(late)).toEqual([["added", id(5), "outside-validity", []]]);
  });

  test("a seq point is the log after that event, judged at the prefix's head", async () => {
    const env = await history();
    const d = diff(env, omar, { from: { seq: env.beforeA }, to: { seq: lastSeq(env.db) } });
    expect(d.from).toMatchObject({ seq: env.beforeA, at: T1 });
    expect(d.to).toMatchObject({ seq: lastSeq(env.db), at: T2 });
    // At T2 item 6's window has begun, item 5's has not, and item 4's has not ended.
    expect(kinds(d)).toEqual([
      // Item 6 was readable at T2, but its window has ended now: withheld.
      ["added", id(6), "outside-validity", ["after"]],
      ["added", id(9), "absent", []],
      ["removed", id(3), "not-active", ["before"]],
      ["changed", id(2), null, []],
    ]);
    expect(d.counts.unchanged).toBe(3);
    const empty = diff(env, omar, { from: { seq: -1 }, to: { seq: env.beforeA } });
    expect(empty.from).toMatchObject({ seq: -1, items: 0, at: NOW });
    expect(empty.counts.added).toBe(5);
  });

  test("omitted points default to a day before now and now", async () => {
    const env = await history();
    const d = diff(env, omar, {});
    expect(d.from?.point).toEqual({ at: "2026-10-25T00:00:00Z" });
    expect(d.to?.point).toEqual({ at: NOW });
  });

  test("a viewer who may not read the scope is refused alike for a scope holding items and one holding none", async () => {
    const env = await history();
    // eve holds a live grant on item 8, which never decides a side.
    for (const scope of ["team:platform", "team:secret", "team:nobody"]) {
      const d = scopeDiff(env.db, env.policy, eve, { scope, from: { at: A } }, NOW);
      expect(d).toEqual({
        answered: false,
        scope,
        reason: diffRefusal(eve, scope),
        from: null,
        to: null,
        counts: { added: 0, removed: 0, changed: 0, unchanged: 0 },
        entries: [],
      });
    }
  });

  test("a member reading as a level the matrix lets read the scope is answered", async () => {
    const env = await history();
    expect(diff(env, ops, { from: { at: A }, to: { at: B } }).counts.changed).toBe(1);
    // The same viewer is refused a scope its level may not read.
    const person = scopeDiff(
      env.db,
      env.policy,
      { ...ops, memberships: ["person:omar"] },
      {
        scope: "person:omar",
      },
      NOW,
    );
    expect(person.answered).toBe(false);
  });

  test("a grant naming another principal is not shown to a member who does not own the item", async () => {
    const env = await history();
    const sam: Actor = { ...omar, id: "person:sam", memberships: ["team:platform"] };
    await env.plane.write(
      omar,
      item(8, {
        content: "granted to eve, now to ada too",
        version: 2,
        grants: [
          { to: "person:eve", class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" },
          { to: "person:ada", class: "semantic", mode: "read", expires: "2027-01-01T00:00:00Z" },
        ],
      }),
      "2026-10-24T00:00:00Z",
    );
    const asOwner = diff(env, omar, { from: { at: A }, to: { at: B } });
    const asSam = diff(env, sam, { from: { at: A }, to: { at: B } });
    const of = (d: ReturnType<typeof scopeDiff>) => d.entries.find((e) => e.item_id === id(8));
    expect(of(asOwner)?.fields).toEqual(["content", "grants", "version"]);
    expect(of(asOwner)?.after?.grants).toHaveLength(2);
    expect(of(asSam)?.fields).toEqual(["content", "version"]);
    expect(of(asSam)?.after?.grants).toEqual([]);
    expect(JSON.stringify(asSam)).not.toContain("person:ada");
  });

  test("every version shown is an item the timeline shows the viewer now", async () => {
    const env = await history();
    const d = diff(env, omar, { from: { seq: -1 }, to: { at: B } });
    const items = new Map(currentItems(env.db).map((i) => [i.id, i]));
    const timeline = visibleEvents(omar, allEvents(env.db), {
      policy: env.policy,
      at: NOW,
      current: (i) => items.get(i),
    }).flatMap((e) => (e.item ? [JSON.stringify(e.item)] : []));
    const shown = d.entries.flatMap((e) => [e.before, e.after]).filter((v) => v !== null);
    expect(shown.length).toBeGreaterThan(0);
    for (const v of shown) expect(timeline).toContain(JSON.stringify(v));
  });

  test("a point after now or past the log's last event is refused before anything is read", async () => {
    const env = await history();
    expect(() => diff(env, omar, { to: { at: "2026-10-27T00:00:00Z" } })).toThrow(InvalidCallError);
    expect(() => diff(env, omar, { to: { seq: lastSeq(env.db) + 1 } })).toThrow(InvalidCallError);
    expect(() => diff(env, omar, { scope: "nowhere" })).toThrow(InvalidCallError);
  });

  test("a from that lies after to is refused, by seq, by time and by the two resolved (finding E8.10-4)", async () => {
    const env = await history();
    expect(() => diff(env, omar, { from: { seq: 3 }, to: { seq: 1 } })).toThrow(/lies after/);
    expect(() => diff(env, omar, { from: { at: B }, to: { at: A } })).toThrow(/lies after/);
    // A time after the last event before A, against that event's seq.
    expect(() => diff(env, omar, { from: { at: B }, to: { seq: env.beforeA } })).toThrow(
      /lies after/,
    );
    expect(() => diff(env, omar, { from: { seq: env.beforeA }, to: { at: T1 } })).not.toThrow();
    // The same points in order are answered; from seq -1 to any point too.
    expect(diff(env, omar, { from: { at: A }, to: { at: B } }).answered).toBe(true);
    expect(diff(env, omar, { from: { seq: -1 }, to: { at: T1 } }).answered).toBe(true);
  });

  test("the diff appends no event", async () => {
    const env = await history();
    const before = lastSeq(env.db);
    diff(env, omar, { from: { at: A } });
    diff(env, eve, { from: { at: A } });
    expect(lastSeq(env.db)).toBe(before);
  });
});

describe("an erased item (redaction, card E9.7)", () => {
  const PROFILE = new URL("../../../pi-package/profiles/twin.yaml", import.meta.url);
  const dana: Actor = {
    id: "person:dana",
    level: "person",
    memberships: ["person:dana", "team:core"],
    source: "user",
  };

  test("is removed with cause erased, its versions the log's redacted copies, never its content", async () => {
    const env = fresh(parsePolicy(readFileSync(PROFILE, "utf8"), "twin.yaml"));
    const note = item(1, { scope: "person:dana", owner: dana.id, content: "dana's secret note" });
    const kept = item(2, { scope: "person:dana", owner: dana.id, content: "dana's other note" });
    for (const it of [note, kept]) {
      const { event } = await env.plane.write(dana, it, T1);
      expect(event.decision, event.reason).toBe("allow");
    }
    const report = await offboard(env.deps, dana, { person: "person:dana", roles: [] }, T2);
    expect(report.decision, report.reason).toBe("allow");
    const d = scopeDiff(
      env.db,
      env.policy,
      dana,
      { scope: "person:dana", from: { at: A }, to: { at: B } },
      NOW,
    );
    expect(kinds(d)).toEqual([
      ["removed", id(1), "erased", []],
      ["removed", id(2), "erased", []],
    ]);
    for (const e of d.entries) expect(e.before?.content).toBe(REDACTED);
    const text = JSON.stringify(d);
    expect(text).not.toContain("secret note");
    expect(text).not.toContain("other note");
    // Both points before the erasure: the same redacted copies, unchanged.
    const before = scopeDiff(
      env.db,
      env.policy,
      dana,
      { scope: "person:dana", from: { at: T1 }, to: { at: A } },
      NOW,
    );
    expect(before.counts).toEqual({ added: 0, removed: 0, changed: 0, unchanged: 2 });
    expect(JSON.stringify(before)).not.toContain("secret note");
  });
});

describe("changedFields", () => {
  test("names each compared field that differs, ignoring key order and store bookkeeping", () => {
    const a = item(1);
    const b = {
      ...a,
      provenance: {
        actor: a.provenance.actor,
        hash: a.provenance.hash,
        ref: a.provenance.ref,
        kind: a.provenance.kind,
      },
      store_ref: { adapter: "fake", key: "elsewhere" },
    } as MemoryItem;
    expect(changedFields(a, b)).toEqual([]);
    expect(changedFields(a, { ...a, valid_to: "2026-11-01T00:00:00Z", confidence: 0.6 })).toEqual([
      "valid_to",
      "confidence",
    ]);
  });
});

describe("a side's position and clock come only from events the viewer sees (finding E8.10-1)", () => {
  const dana: Actor = {
    id: "person:dana",
    level: "person",
    memberships: ["person:dana", "team:core"],
    source: "user",
  };
  const eveW: Actor = { ...eve, memberships: ["person:eve"] };
  const EVE_AT = "2026-10-21T13:37:42Z";

  /** Dana writes in team:core at seq 0 and seq 2; eve, between them, in her own scope. */
  async function interleaved() {
    const env = fresh();
    for (const [as, it, at] of [
      [dana, item(1, { scope: "team:core", owner: dana.id }), "2026-10-20T09:00:00Z"],
      [eveW, item(2, { scope: "person:eve", owner: eveW.id }), EVE_AT],
      [dana, item(3, { scope: "team:core", owner: dana.id }), "2026-10-22T09:00:00Z"],
    ] as const) {
      const { event } = await env.plane.write(as, it, at);
      expect(event.decision, event.reason).toBe("allow");
    }
    return env;
  }
  const core = (env: Awaited<ReturnType<typeof interleaved>>, q: object) =>
    scopeDiff(env.db, env.policy, dana, { scope: "team:core", ...q }, NOW);

  test("a seq naming another scope's event reports the viewer's last event before it, and its time", async () => {
    const env = await interleaved();
    const d = core(env, { from: { seq: 1 }, to: { seq: 2 } });
    expect(d.from).toMatchObject({ point: { seq: 1 }, seq: 0, at: "2026-10-20T09:00:00Z" });
    expect(d.to).toMatchObject({ seq: 2, at: "2026-10-22T09:00:00Z" });
    expect(JSON.stringify(d)).not.toContain(EVE_AT);
  });

  test("stepping a time point across another scope's event changes nothing but the time asked", async () => {
    const env = await interleaved();
    const answers = new Set<string>();
    for (const second of ["40", "41", "42", "43", "44"]) {
      const at = `2026-10-21T13:37:${second}Z`;
      const d = core(env, { from: { at }, to: { at: "2026-10-23T00:00:00Z" } });
      expect(d.from?.seq).toBe(0);
      answers.add(JSON.stringify(d).replaceAll(at, "<asked>"));
    }
    expect(answers.size).toBe(1);
  });

  test("every reported seq and time is a timeline event's, the point's own, or now", async () => {
    const env = await interleaved();
    const items = new Map(currentItems(env.db).map((i) => [i.id, i]));
    const timeline = visibleEvents(dana, allEvents(env.db), {
      policy: env.policy,
      at: NOW,
      current: (i) => items.get(i),
    });
    const seqs = new Set([-1, ...timeline.map((e) => e.seq)]);
    const times = new Set([NOW, ...timeline.map((e) => e.ts)]);
    const points = [{ seq: -1 }, { seq: 0 }, { seq: 1 }, { seq: 2 }, { at: EVE_AT }, { at: T1 }];
    for (const from of points)
      for (const to of points) {
        let d: ReturnType<typeof scopeDiff>;
        try {
          d = core(env, { from, to });
        } catch {
          continue;
        }
        for (const [side, point] of [
          [d.from, from],
          [d.to, to],
        ] as const) {
          expect(seqs.has(side?.seq ?? -2)).toBe(true);
          const own = "at" in point ? point.at : null;
          expect(side?.at === own || times.has(side?.at ?? "")).toBe(true);
        }
      }
  });
});

describe("a write that moves an item out of the scope (verification V-1)", () => {
  const owner: Actor = {
    id: "person:dana",
    level: "person",
    memberships: ["person:dana", "team:core", "team:b"],
    source: "user",
  };
  const frank: Actor = {
    id: "person:frank",
    level: "person",
    memberships: ["person:frank", "team:core"],
    source: "user",
  };
  const NOW_V = "2026-10-26T00:00:00Z";

  /** Dana writes item 1 into team:core, then moves it to team:b, which frank does not read. */
  async function moved(times: string[]) {
    const env = fresh();
    const steps = [
      item(1, { scope: "team:core", owner: owner.id, content: "the moved note" }),
      item(1, { scope: "team:b", owner: owner.id, content: "the moved note", version: 2 }),
    ];
    for (const [i, it] of steps.entries()) {
      const { event } = await env.plane.write(owner, it, times[i] as string);
      expect(event.decision, event.reason).toBe("allow");
    }
    return env;
  }

  test("the review's frank example: the default diff removes the moved item, cause moved", async () => {
    const env = await moved(["2026-10-24T00:00:00Z", "2026-10-25T12:00:00Z"]);
    const d = scopeDiff(env.db, env.policy, frank, { scope: "team:core" }, NOW_V);
    expect(d.from).toMatchObject({ point: { at: "2026-10-25T00:00:00Z" }, items: 1 });
    expect(d.to?.items).toBe(0);
    expect(kinds(d)).toEqual([["removed", id(1), "moved", ["before"]]]);
    // The move is frank's to see, so its seq and time are reported; never team:b.
    expect(d.to).toMatchObject({ seq: 1, at: NOW_V });
    expect(JSON.stringify(d)).not.toContain("team:b");
  });

  test("two sides reporting the same seq hold the same items around the move", async () => {
    const env = fresh();
    for (const [it, at] of [
      [item(1, { scope: "team:core", owner: owner.id }), "2026-10-20T09:00:00Z"],
      [item(1, { scope: "team:b", owner: owner.id, version: 2 }), "2026-10-21T13:37:42Z"],
      [item(2, { scope: "team:core", owner: owner.id }), "2026-10-22T09:00:00Z"],
    ] as const) {
      const { event } = await env.plane.write(owner, it, at);
      expect(event.decision, event.reason).toBe("allow");
    }
    const ask = (from: DiffPoint, to: DiffPoint) =>
      scopeDiff(env.db, env.policy, frank, { scope: "team:core", from, to }, NOW_V);
    const bySeq = ask({ seq: 0 }, { seq: 2 });
    const byTime = ask({ at: "2026-10-20T12:00:00Z" }, { seq: 2 });
    expect(bySeq.from?.seq).toBe(0);
    expect(byTime.from?.seq).toBe(0);
    expect([bySeq.from?.items, byTime.from?.items]).toEqual([1, 1]);
    expect(kinds(byTime)).toEqual(kinds(bySeq));
    // Between two times before the move, nothing changed.
    expect(ask({ seq: 0 }, { at: "2026-10-20T12:00:00Z" }).counts).toEqual({
      added: 0,
      removed: 0,
      changed: 0,
      unchanged: 1,
    });
  });

  test("frank's timeline shows the move out without its target, item or reason; dana's shows it whole", async () => {
    const env = await moved(["2026-10-24T00:00:00Z", "2026-10-25T12:00:00Z"]);
    const items = new Map(currentItems(env.db).map((i) => [i.id, i]));
    const view = { policy: env.policy, at: NOW_V, current: (i: string) => items.get(i) };
    const frankSees = visibleEvents(frank, allEvents(env.db), view);
    expect(frankSees.map((e) => e.seq)).toEqual([0, 1]);
    const move = frankSees[1];
    expect(move).toMatchObject({ item_id: id(1), scope_from: "team:core", scope_to: null });
    expect(move?.item).toBeUndefined();
    expect(JSON.stringify(move)).not.toContain("team:b");
    // A fixed rule id and reason, nothing of the write's own (V2-1, V2-3).
    expect(move?.policy_id).toBe(MOVED_OUT_ID);
    expect(move?.reason).toBe(
      `person:dana moved item ${id(1)} out of team:core into a scope you may not read`,
    );
    const danaSees = visibleEvents(owner, allEvents(env.db), view);
    expect(danaSees[1]).toMatchObject({ scope_to: "team:b" });
    // Not a member of team:core: no move is shown.
    expect(visibleEvents(eve, allEvents(env.db), view)).toEqual([]);
  });

  test("a move whose new version a content guard holds shows no guard's rule or reason (V2-1)", async () => {
    const env = fresh(testPolicy({ content_guards: { secrets: "review" } }));
    const token = `ghp_${"a1B2c3D4e5".repeat(3)}a1B2c3`;
    for (const [it, at] of [
      [
        item(1, { scope: "team:core", owner: owner.id, content: "the deploy note" }),
        "2026-10-24T00:00:00Z",
      ],
      [
        item(1, { scope: "team:b", owner: owner.id, content: `deploy with ${token}`, version: 2 }),
        "2026-10-25T12:00:00Z",
      ],
    ] as const) {
      const { event } = await env.plane.write(owner, it, at);
      expect(event.decision, event.reason).toBe("allow");
    }
    const held = allEvents(env.db)[1];
    expect(held?.policy_id).toBe("engram/write/secret");
    const items = new Map(currentItems(env.db).map((i) => [i.id, i]));
    const view = { policy: env.policy, at: NOW_V, current: (i: string) => items.get(i) };
    const move = visibleEvents(frank, allEvents(env.db), view)[1];
    expect(move?.policy_id).toBe(MOVED_OUT_ID);
    const text = JSON.stringify(move);
    for (const word of ["secret", "github", "team:b", token]) expect(text).not.toContain(word);
  });

  test("a refused move is no move: the next rewrite in place is an ordinary write (V2-2)", async () => {
    const env = fresh();
    for (const [it, at, decision] of [
      [item(1, { scope: "team:core", owner: owner.id }), "2026-10-24T00:00:00Z", "allow"],
      [
        item(1, { scope: "team:b", owner: owner.id, version: 2, confidence: 0.1 }),
        "2026-10-25T00:00:00Z",
        "deny",
      ],
      [
        item(1, { scope: "team:core", owner: owner.id, version: 2 }),
        "2026-10-25T12:00:00Z",
        "allow",
      ],
    ] as const) {
      const { event } = await env.plane.write(owner, it, at);
      expect(event.decision, event.reason).toBe(decision);
    }
    const items = new Map(currentItems(env.db).map((i) => [i.id, i]));
    const view = { policy: env.policy, at: NOW_V, current: (i: string) => items.get(i) };
    const frankSees = visibleEvents(frank, allEvents(env.db), view);
    expect(frankSees.map((e) => [e.seq, e.policy_id === MOVED_OUT_ID, e.scope_to])).toEqual([
      [0, false, "team:core"],
      [2, false, "team:core"],
    ]);
    // A member of team:b is shown no move into or out of its scope.
    const bea: Actor = { ...frank, id: "person:bea", memberships: ["team:b"] };
    expect(
      visibleEvents(bea, allEvents(env.db), view).map((e) => [e.seq, e.policy_id === MOVED_OUT_ID]),
    ).toEqual([[1, false]]);
  });
});

describe("a time point is cut only by events the viewer sees (verification V-5)", () => {
  const dana: Actor = {
    id: "person:dana",
    level: "person",
    memberships: ["person:dana", "team:core"],
    source: "user",
  };
  test("an invisible event with a later ts, appended before a backdated visible one, does not cut", async () => {
    const env = fresh();
    for (const [as, it, at] of [
      [eve, item(1, { scope: "person:eve", owner: eve.id }), "2026-10-22T00:00:00Z"],
      [dana, item(2, { scope: "team:core", owner: dana.id }), "2026-10-21T00:00:00Z"],
    ] as const) {
      const { event } = await env.plane.write(as, it, at);
      expect(event.decision, event.reason).toBe("allow");
    }
    const d = scopeDiff(
      env.db,
      env.policy,
      dana,
      { scope: "team:core", from: { seq: -1 }, to: { at: "2026-10-21T12:00:00Z" } },
      NOW,
    );
    expect(d.to).toMatchObject({ seq: 1, items: 1 });
    expect(kinds(d)).toEqual([["added", id(2), "absent", []]]);
  });
});

describe("a resolved reversal at one judged time (verification V-6)", () => {
  const dana: Actor = {
    id: "person:dana",
    level: "person",
    memberships: ["person:dana", "team:core"],
    source: "user",
  };
  test("is refused by seq when both sides are judged at the same time", async () => {
    const env = fresh();
    for (const [it, at] of [
      [item(1, { scope: "team:core", owner: dana.id }), "2026-10-22T00:00:00Z"],
      [item(2, { scope: "team:core", owner: dana.id }), "2026-10-21T00:00:00Z"],
    ] as const) {
      const { event } = await env.plane.write(dana, it, at);
      expect(event.decision, event.reason).toBe("allow");
    }
    // from: both events (head 10-22T00); to: seq 0 (head 10-22T00). Same time, from later.
    expect(() =>
      scopeDiff(
        env.db,
        env.policy,
        dana,
        { scope: "team:core", from: { at: "2026-10-22T00:00:00Z" }, to: { seq: 0 } },
        NOW,
      ),
    ).toThrow(/lies after/);
  });
});

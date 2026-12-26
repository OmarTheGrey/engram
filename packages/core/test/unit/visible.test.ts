// visibleEvents (plan decision 5, ADR 0027 decision 7): a viewer sees the
// events in its member scopes and the events it made; an event naming no
// scope (a read, a bypass) only its maker sees. Checked here on events the
// real Plane appends; the property over generated events is in
// test/property/visible-events.test.ts.
import { describe, expect, it } from "vitest";
import { UnknownReadError } from "../../src/actor.ts";
import { auditPredicate } from "../../src/audit/report.ts";
import { scopeDiff } from "../../src/diff.ts";
import { itemById } from "../../src/items.ts";
import {
  MEMBERSHIP_CHANGE_ID,
  POLICY_CHANGE_ID,
  recordMembershipsNow,
  recordPolicyNow,
} from "../../src/plane/governance.ts";
import type { MemoryEvent, MemoryItem } from "../../src/schema.ts";
import { eventVisibleTo, visibleEvents } from "../../src/visible.ts";
import { AT, fresh, id, item, testPolicy } from "./plane/helpers.ts";

const omar = {
  id: "person:omar",
  level: "person" as const,
  memberships: ["person:omar", "team:platform"],
};
const sara = { id: "person:sara", level: "person" as const, memberships: ["person:sara"] };
const ali = { id: "person:ali", level: "person" as const, memberships: ["team:platform"] };

async function workload() {
  const w = fresh();
  await w.plane.write({ ...omar, source: "user" }, item(1), AT);
  await w.plane.write(
    { ...sara, source: "user" },
    item(2, { scope: "person:sara", owner: "person:sara" }),
    AT,
  );
  await w.plane.read(sara, { at: AT });
  await w.plane.recordBypass(sara, { command: "mem0 add x", store: "mem0" }, AT);
  return w;
}

/** The read filter's view of the workload's log now. */
const view = (w: Awaited<ReturnType<typeof workload>>) => ({
  policy: w.policy,
  at: AT,
  current: (id: string) => itemById(w.db, id),
});

describe("visibleEvents", () => {
  it("shows a viewer the events in its member scopes and the events it made", async () => {
    const w = await workload();
    const { plane } = w;
    const all = plane.events();
    expect(visibleEvents(omar, all, view(w)).map((e) => e.op)).toEqual(["write"]);
    expect(visibleEvents(sara, all, view(w)).map((e) => e.op)).toEqual([
      "write",
      "read",
      "bypass_blocked",
    ]);
  });

  it("shows a member of a scope another actor's write into it", async () => {
    const w = await workload();
    const { plane } = w;
    const seen = visibleEvents(ali, plane.events(), view(w));
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ op: "write", actor: "person:omar", scope_to: "team:platform" });
  });

  it("never shows another actor's read or bypass, which name no scope", async () => {
    const w = await workload();
    const { plane } = w;
    const others = visibleEvents(omar, plane.events(), view(w)).filter((e) => e.actor !== omar.id);
    expect(others).toEqual([]);
  });

  it("shows an event whose source scope is a member scope", () => {
    const event = {
      id: "01920000-0000-7000-8000-000000000001",
      seq: 0,
      ts: AT,
      op: "retire" as const,
      item_id: null,
      actor: "person:sara",
      scope_from: "team:platform",
      scope_to: "org",
      decision: "allow" as const,
      reason: "superseded",
      policy_id: "p",
      schema_version: 1 as const,
    };
    const policy = testPolicy();
    const x = (memberships: string[]) => ({
      id: "person:x",
      level: "person" as const,
      memberships,
    });
    expect(eventVisibleTo(ali, event, policy)).toBe(true);
    expect(eventVisibleTo(x(["org"]), event, policy)).toBe(true);
    expect(eventVisibleTo(x(["team:other"]), event, policy)).toBe(false);
    // A member whose level the read matrix stops sees it no more (RV-CORE-4).
    const team = { ...x(["team:platform"]), level: "team" as const };
    expect(eventVisibleTo(team, event, policy)).toBe(true);
    expect(eventVisibleTo({ ...team, level: "role" as const }, event, policy)).toBe(false);
  });

  it("keeps the log's order", async () => {
    const w = await workload();
    const { plane } = w;
    const seen = visibleEvents(sara, plane.events(), view(w)).map((e) => e.seq);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });
});

describe("the items events carry (review finding R3-4)", () => {
  it("shows no event of a member scope the read matrix does not let the viewer read (RV-CORE-4)", async () => {
    const w = await workload();
    await w.plane.write({ ...omar, source: "user" }, item(3, { scope: "person:omar" }), AT);
    // A team-level reader may read team and org scopes only, whatever it is a member of.
    const teamReader = {
      id: "person:tess",
      level: "team" as const,
      memberships: ["person:omar", "team:platform"],
    };
    const seen = visibleEvents(teamReader, w.plane.events(), view(w));
    // Before card RV7 the event was shown with its item withheld; now it is not shown.
    expect(seen.find((e) => e.scope_to === "person:omar")).toBeUndefined();
    expect(seen.find((e) => e.scope_to === "team:platform")?.item?.content).toBe("fact number 1");
  });

  it("withholds the item of an event whose item has since been retired", async () => {
    const w = await workload();
    const at = AT;
    const retired = new Map([
      [id(1), { ...(itemById(w.db, id(1)) as MemoryItem), status: "retired" as const }],
    ]);
    const seen = visibleEvents(ali, w.plane.events(), {
      policy: w.policy,
      at,
      current: (x) => retired.get(x),
    });
    expect(seen[0]?.op).toBe("write");
    expect(seen[0]?.item).toBeUndefined();
  });
});

describe("explain on an id that names no read", () => {
  it("throws UnknownReadError naming the id", async () => {
    const w = await workload();
    const { plane } = w;
    const write = plane.events()[0];
    await expect(plane.explain(omar, write?.id ?? "")).rejects.toBeInstanceOf(UnknownReadError);
    await expect(plane.explain(omar, "nope")).rejects.toThrow("nope names no read event");
  });
});

// The review of card GV32b: a governance event names no scope and its actor is
// whoever started the process, so the maker's exemption showed that id every
// other actor's membership changes. A membership change is its subject's.
describe("a recorded membership change (card GV32b)", () => {
  const LATER = "2026-11-02T12:00:00Z";
  const user = (id_: string, memberships: string[]) =>
    [id_, [{ level: "person" as const, memberships, source: "user" as const }]] as const;

  /** A log whose process omar started: a policy change, then sara given role:payroll. */
  async function governed() {
    const w = await workload();
    let n = 9_000;
    const newId = () => id(++n);
    const base = { recorder: omar.id, at: LATER, newId };
    recordPolicyNow(w.db, { ...base, policy: testPolicy({ id: "other" }) });
    recordPolicyNow(w.db, { ...base, policy: w.policy });
    const reread = (memberships: string[]) =>
      recordMembershipsNow(w.db, {
        ...base,
        configured: new Map([user(omar.id, omar.memberships), user(sara.id, memberships)]),
        policy: w.policy,
        files: ["key file"],
      });
    reread(["person:sara"]);
    const [change] = reread(["person:sara", "role:payroll"]).events;
    return { ...w, change: change as MemoryEvent };
  }
  const rules = (events: readonly MemoryEvent[]) =>
    events.filter((e) => e.op === "gate").map((e) => e.policy_id);

  it("is shown to the actor it changed, not to the one whose process recorded it; a policy change to its maker", async () => {
    const w = await governed();
    const all = w.plane.events();
    expect(w.change).toMatchObject({ actor: omar.id, policy_id: MEMBERSHIP_CHANGE_ID });
    expect(rules(visibleEvents(omar, all, view(w)))).toEqual([POLICY_CHANGE_ID]);
    expect(rules(visibleEvents(sara, all, view(w)))).toEqual([MEMBERSHIP_CHANGE_ID]);
    expect(rules(visibleEvents(ali, all, view(w)))).toEqual([]);
    expect(eventVisibleTo(omar, w.change, w.policy)).toBe(false);
    // One whose record does not read back is shown to no one.
    const unread = { ...w.change, reason: "edited" };
    expect(eventVisibleTo(omar, unread, w.policy)).toBe(false);
    expect(eventVisibleTo(sara, unread, w.policy)).toBe(false);
  });

  it("moves no side of the maker's scope diff and is in no count of the maker's audit statement", async () => {
    const w = await governed();
    const diff = scopeDiff(
      w.db,
      w.policy,
      omar,
      { scope: "team:platform", to: { at: LATER } },
      LATER,
    );
    // The policy change is the last event omar may see; the membership change after it is not.
    expect(diff.to?.seq).toBe(w.change.seq - 1);
    const statement = (viewer: typeof omar) =>
      auditPredicate({
        events: w.plane.events(),
        start: 0,
        log: "log",
        head: { size: w.change.seq + 1, hash: "0".repeat(64), seq: w.change.seq },
        checkpoint: null,
        policy: w.policy,
        from: "2026-01-01T00:00:00Z",
        to: "2027-01-01T00:00:00Z",
        at: LATER,
        viewer,
      }).by_rule;
    expect(statement(omar)[MEMBERSHIP_CHANGE_ID]).toBeUndefined();
    expect(statement(omar)[POLICY_CHANGE_ID]).toEqual({ allow: 1 });
    expect(statement(sara)[MEMBERSHIP_CHANGE_ID]).toEqual({ allow: 1 });
  });
});

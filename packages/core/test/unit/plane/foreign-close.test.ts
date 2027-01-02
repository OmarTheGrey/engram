// Card GV73: a request is closed by a decision on its own item and by nothing
// else. Before it, the queue closed a request at any allowed promotion of an
// item whose lineage starts at the request's, and a writer names what they
// like there: so anyone could make a request they cannot read disappear, by
// accepting an item of their own that names it.
//
// Through the real Plane, on both backends: the request stands whoever names
// its item, a promotion of the item itself still closes it with the event it
// always did, and what the promoter is told, and what their call costs, is the
// same whether the item they name waits for review, is active, or was never in
// the log.
import { createFakeAdapter } from "@engram/adapters";
import { expect, test, vi } from "vitest";
import { countingDb } from "../../../bench/count.ts";
import { postgresWire } from "../../../src/db/postgres.ts";
import { currentItems } from "../../../src/events.ts";
import { verifyProjection } from "../../../src/log/projection-verify.ts";
import { timeline } from "../../../src/plane/timeline.ts";
import { type Actor, approvalQueue, createPlane } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { visibleEvents } from "../../../src/visible.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { AT, id, item, testPolicy } from "./helpers.ts";

const work = vi.hoisted(() => ({ parsed: 0 }));
vi.mock("../../../src/crypto/sealed.ts", async (original) => {
  const m = await original<typeof import("../../../src/crypto/sealed.ts")>();
  return {
    ...m,
    parseItem: (...a: Parameters<typeof m.parseItem>) => {
      work.parsed++;
      return m.parseItem(...a);
    },
    parseEvent: (...a: Parameters<typeof m.parseEvent>) => {
      work.parsed++;
      return m.parseEvent(...a);
    },
  };
});

const user = (name: string, memberships: string[]): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...memberships],
  source: "user",
});
const omar = user("omar", ["team:platform", "role:lead"]);
const ada = user("ada", ["team:platform", "role:lead", "org"]);
/** In none of the team's scopes. */
const eve = user("eve", []);
/** A member of the team whom no route names. */
const bob = user("bob", ["team:platform", "org"]);

const base = testPolicy();
const POLICY: Policy = {
  ...base,
  write: base.write.map((r) => ({ ...r, requires_review: true })),
  approval: {
    routes: [
      { scope: "team", approvers: ["role:lead"], expires_after: 3600 },
      { scope: "org", approvers: ["role:lead"], expires_after: 3600 },
      { scope: "person", approvers: ["owner"] },
    ],
  },
};

function open(backend: Backend, policy = POLICY) {
  const db = backend.migrated();
  const counter = countingDb(db);
  let n = 0;
  const plane = createPlane({
    db: counter.db,
    adapter: createFakeAdapter(),
    policy,
    newId: () => id(900_000 + ++n),
  });
  return { db, counter, plane, queue: () => approvalQueue(policy, plane.events(), AT) };
}
type Log = ReturnType<typeof open>;

/** Omar's item, held for the team's leads. */
async function request(log: Log, n = 1, over: Partial<MemoryItem> = {}) {
  const w = await log.plane.write(omar, item(n, over), AT);
  expect(w.event.decision, w.event.reason).toBe("allow");
}
/** `by` writes an item of its own naming `from` as its source, and accepts it. */
async function accept(log: Log, by: Actor, from: string[], n = 50) {
  const mine = item(n, { scope: by.id, owner: by.id, lineage: from, status: "candidate" });
  const w = await log.plane.write(by, mine, AT);
  expect(w.event.decision, w.event.reason).toBe("allow");
  const done = await log.plane.promote(by, id(n), by.id, AT, { review: true });
  expect(done.decision, done.event.reason).toBe("allow");
  return done;
}
const waiting = { state: "pending", closed_by: null, closer: null };

forEachBackend((backend) => {
  test("an outsider who names a request's item as their source leaves the request waiting", async () => {
    const log = open(backend);
    await request(log);
    expect(await log.plane.approvals(eve, AT)).toEqual([]);
    const before = await log.plane.approvals(ada, AT);
    expect(before).toMatchObject([{ item_id: id(1), may_decide: true, ...waiting }]);
    await accept(log, eve, [id(1)]);
    expect(await log.plane.approvals(ada, AT)).toEqual(before);
    expect(log.queue()[0]).toMatchObject({ item_id: id(1), ...waiting });
    // And it can still be decided.
    const done = await log.plane.promote(ada, id(1), "team:platform", AT, {
      review: true,
      reviewedVersion: 1,
    });
    expect(done.decision).toBe("allow");
    expect(log.queue()[0]).toMatchObject({ state: "approved", closed_by: done.event.id });
    log.db.close();
  });

  test("nor does a member of its scope, whose promotion lands in the request's own target", async () => {
    const log = open(backend);
    await request(log);
    // Bob's own item of the team names omar's; ada approves bob's alone.
    const mine = item(60, { owner: bob.id, lineage: [id(1)], content: "another fact" });
    expect((await log.plane.write(bob, mine, AT)).event.decision).toBe("allow");
    const done = await log.plane.promote(ada, id(60), "team:platform", AT, { review: true });
    expect(done.decision, done.event.reason).toBe("allow");
    expect(log.queue()).toMatchObject([
      { item_id: id(1), ...waiting },
      { item_id: id(60), state: "approved", closed_by: done.event.id },
    ]);
    log.db.close();
  });

  test("a promotion of the item into a new version closes it, by the promotion's own event", async () => {
    const log = open(backend);
    await request(log);
    // A request to widen it waits beside its own.
    expect((await log.plane.promote(omar, id(1), "org", AT)).decision).toBe("deny");
    const wide = { ...omar, memberships: [...omar.memberships, "org"] };
    expect((await log.plane.promote(wide, id(1), "org", AT)).decision).toBe("ask");
    const done = await log.plane.promote(ada, id(1), "org", AT, { review: true });
    expect(done.decision, done.event.reason).toBe("allow");
    const closed = { closed_by: done.event.id, closer: ada.id, closed_under: done.event.policy_id };
    const want = [
      { target: "team:platform", state: "denied", ...closed },
      { target: "org", state: "approved", ...closed },
    ];
    expect(log.queue()).toMatchObject(want);
    expect(await log.plane.approvals(ada, AT)).toMatchObject(want);
    log.db.close();
  });

  test("an item made of the new version, and accepted later, moves nothing of the source's", async () => {
    const log = open(backend);
    await request(log);
    const done = await log.plane.promote(ada, id(1), "org", AT, { review: true });
    const before = log.queue();
    await accept(log, eve, [id(1)]);
    await accept(log, eve, [done.item?.id as string], 51);
    expect(log.queue().filter((r) => r.item_id === id(1))).toEqual(before);
    expect(before[0]).toMatchObject({ state: "denied", closed_by: done.event.id });
    log.db.close();
  });

  test("what closed a request is on its approver's timeline, read by its tables or over the log, and the tables hold", async () => {
    const log = open(backend);
    await request(log);
    await request(log, 2, { content: "another fact" });
    await accept(log, eve, [id(1)]);
    await log.plane.refuse(ada, id(2), "no", AT);
    const done = await log.plane.promote(ada, id(1), "org", AT, { review: true });
    await accept(log, eve, [id(1), id(2)], 51);
    const requests = await log.plane.approvals(ada, AT);
    expect(requests).toEqual(
      log
        .queue()
        .flatMap((r) => (r.scope === "team:platform" ? [{ ...r, may_decide: false }] : [])),
    );
    const deps = { db: log.db, policy: POLICY };
    const page = timeline(deps, ada, AT, {}).entries.map((e) => e.shown);
    const items = new Map(currentItems(log.db).map((i) => [i.id, i]));
    const view = { policy: POLICY, at: AT, current: (i: string) => items.get(i) };
    expect(page).toEqual(visibleEvents(ada, log.plane.events(), view));
    for (const r of requests) {
      const by = page.find((e) => e.id === r.closed_by);
      expect([by?.actor, by?.policy_id, by?.ts]).toEqual([r.closer, r.closed_under, r.closed_at]);
    }
    expect(requests.map((r) => r.closed_by)).toContain(done.event.id);
    // Nothing of eve's is on it, nor of the requests on hers.
    expect(page.some((e) => e.actor === eve.id)).toBe(false);
    const hers = timeline(deps, eve, AT, {}).entries;
    expect(hers.some((e) => requests.some((r) => r.item_id === e.shown.item_id))).toBe(false);
    expect(verifyProjection(log.db).first).toBeNull();
    log.db.close();
  });

  // What the promoter is told. Each world holds another thing under the id eve
  // names, none of which she may read; every world is asked the same.
  const WORLDS: [string, (log: Log) => Promise<void>][] = [
    ["an id the log never held", async () => {}],
    ["a request that waits", (log) => request(log)],
    [
      "a request refused",
      async (log) => {
        await request(log);
        await log.plane.refuse(ada, id(1), "no", AT);
      },
    ],
    [
      "an item rewritten often, that came from others",
      async (log) => {
        await request(log, 2);
        await request(log, 1, { lineage: [id(2)] });
        for (const version of [2, 3, 4])
          await request(log, 1, { version, lineage: [id(2)], content: `version ${version}` });
      },
    ],
  ];
  test("the promoter is told the same, at the same cost, whatever the id they name holds", async () => {
    const asked: unknown[] = [];
    for (const [what, fill] of WORLDS) {
      const log = open(backend);
      await fill(log);
      const mine = item(50, {
        ...{ scope: eve.id, owner: eve.id, lineage: [id(1)], status: "candidate" },
      });
      await log.plane.write(eve, mine, AT);
      const from = log.plane.events().length;
      const costs: unknown[] = [];
      const ask = async (call: () => Promise<unknown>) => {
        log.counter.reset();
        work.parsed = 0;
        const trips = postgresWire(log.db)?.roundTrips ?? 0;
        const answer = await call();
        costs.push({
          ...log.counter.counts(),
          parsed: work.parsed,
          trips: (postgresWire(log.db)?.roundTrips ?? 0) - trips,
        });
        return answer;
      };
      // Ids and places are the world's own: how many events it holds already.
      const plain = (v: unknown) =>
        JSON.parse(
          JSON.stringify(v, (k, x) => (k === "seq" ? undefined : x)).replaceAll(
            /01920000-0000-7000-8000-0000009\d{5}/g,
            "new",
          ),
        );
      const answers = [
        await ask(() => log.plane.approvals(eve, AT)),
        await ask(() => log.plane.promote(eve, id(50), eve.id, AT, { review: false })),
        await ask(() => log.plane.promote(eve, id(50), eve.id, AT, { review: true })),
        await ask(() => log.plane.promote(eve, id(50), eve.id, AT, { review: true })),
      ];
      expect(answers.slice(1).map((a) => (a as { decision: string }).decision)).toEqual([
        "ask",
        "allow",
        "deny",
      ]);
      const made = log.plane.events().slice(from);
      asked.push({ what: "", answers: plain(answers), events: plain(made), costs });
      expect(asked.at(-1), what).toEqual(asked[0]);
      log.db.close();
    }
  });
});

// Card TW40's review, finding F3: a declaration made on another handle
// between a decision and its commit makes the decision stale (commit.ts
// staleness, Basis.consent). Two real connections to one log, on SQLite and
// on embedded Postgres, as trust-cross-handle.test.ts has them: the first
// handle is paused at its store write, after its decision; the second
// declares an opt-out of the scope covering it; the first is then refused at
// its commit (a write under engram/write/conflict, an owner's acceptance
// under engram/promote/conflict), the store is put back, and nothing covered
// is recorded. A declaration that covers nothing the write holds leaves it to
// land.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { describe, expect, test } from "vitest";
import type { Adapter } from "../../../src/adapter.ts";
import { migrate } from "../../../src/db/migrate.ts";
import { itemById } from "../../../src/items.ts";
import { PROMOTE_CONFLICT_ID, WRITE_CONFLICT_ID } from "../../../src/plane/commit.ts";
import { type Actor, createPlane } from "../../../src/plane.ts";
import { parsePolicy } from "../../../src/policy/load.ts";
import { importedWrite } from "../../../src/portable.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { type Backend, forEachBackend } from "../../db/backends.ts";
import { AT, id, item } from "./helpers.ts";

const TWIN: Policy = parsePolicy(
  readFileSync(new URL("../../../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const LATER = "2026-10-25T13:00:00Z";
const dana: Actor & { source: "user" } = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const agent: Actor = { ...dana, source: "model" };

/** The first handle's adapter: its next store write waits until released. */
function pausable(store: Adapter) {
  let hold: { arrive: () => void; gate: Promise<void> } | null = null;
  const adapter: Adapter = Object.assign(Object.create(store) as Adapter, {
    write: async (it: MemoryItem) => {
      const h = hold;
      hold = null;
      if (h) {
        h.arrive();
        await h.gate;
      }
      return store.write(it);
    },
  });
  const pause = () => {
    let arrive = () => {};
    let release = () => {};
    const arrived = new Promise<void>((r) => {
      arrive = r;
    });
    const gate = new Promise<void>((r) => {
      release = r;
    });
    hold = { arrive, gate };
    return { arrived, release };
  };
  return { adapter, pause };
}

function setup(backend: Backend) {
  const [mine, theirs] = backend.pair();
  migrate(mine);
  const store = createFakeAdapter({ history: false });
  const a = pausable(store);
  let n = 0;
  const plane = createPlane({
    db: mine,
    adapter: a.adapter,
    policy: TWIN,
    newId: () => id(800_000 + ++n),
  });
  const planeTheirs = createPlane({
    db: theirs,
    adapter: store,
    policy: TWIN,
    newId: () => id(700_000 + ++n),
  });
  return { mine, store, a, plane, planeTheirs };
}

const salary = (n: number) =>
  item(n, {
    scope: "person:dana",
    owner: "person:dana",
    content: "Dana's salary review is in March.",
  });

forEachBackend((backend) => {
  describe("TW40 a declaration on another handle between a decision and its commit", () => {
    test("a write it covers is refused at its commit under engram/write/conflict, and nothing is stored", async () => {
      const env = setup(backend);
      const held = env.a.pause();
      const write = env.plane.write(agent, salary(1), LATER);
      await held.arrived;
      const d = await env.planeTheirs.declareConsent(
        dana,
        { scope: "person:dana", topic: "salary" },
        AT,
      );
      expect(d.decision).toBe("allow");
      held.release();
      const r = await write;
      expect(r.event).toMatchObject({ decision: "deny", policy_id: WRITE_CONFLICT_ID });
      expect(r.event.reason).toContain("an opt-out of person:dana was declared after the decision");
      expect(itemById(env.mine, id(1))).toBeUndefined();
      expect(await env.store.list("person:dana")).toEqual([]);
    });

    test("an owner's acceptance of a candidate it covers is refused at its commit under engram/promote/conflict", async () => {
      const env = setup(backend);
      const { actor, item: row } = importedWrite(
        dana,
        {
          class: "semantic",
          content: "Dana's salary review is in March.",
          confidence: 0.7,
          valid_from: "2026-10-01T00:00:00Z",
          valid_to: null,
          ttl: null,
          status: "active",
          provenance: { kind: "user" },
          ref: "engram-bundle:tw40",
        },
        { id: id(2), scope: "person:dana", lineage: [] },
      );
      expect((await env.plane.write(actor, row, AT)).item?.status).toBe("candidate");
      const held = env.a.pause();
      const accept = env.plane.promote(dana, id(2), "person:dana", LATER, { review: true });
      await held.arrived;
      await env.planeTheirs.declareConsent(dana, { scope: "person:dana", topic: "salary" }, AT);
      held.release();
      const r = await accept;
      expect(r.event).toMatchObject({ decision: "deny", policy_id: PROMOTE_CONFLICT_ID });
      expect(itemById(env.mine, id(2))?.status).toBe("candidate");
    });

    test("a declaration in another person's scope leaves the write to land", async () => {
      const env = setup(backend);
      const held = env.a.pause();
      const write = env.plane.write(agent, salary(3), LATER);
      await held.arrived;
      const sam: Actor = {
        id: "person:sam",
        level: "person",
        memberships: ["person:sam"],
        source: "user",
      };
      await env.planeTheirs.declareConsent(sam, { scope: "person:sam", topic: "salary" }, AT);
      held.release();
      expect((await write).event.decision).toBe("allow");
    });
  });
});

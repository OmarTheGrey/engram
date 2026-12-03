// Card E8.10 over the HTTP API: POST /diff answers core's scopeDiff at the
// server's clock. A member of a scope gets its added, removed and changed
// items between two points; anyone else gets one refusal whatever the scope
// holds; a point after the clock or past the last event is 400; nothing is
// appended.
import { describe, expect, it } from "vitest";
import * as C from "../src/contract.ts";
import { dana, eve, itemFor, testWorkspace } from "./helpers.ts";

const clock = { now: "2026-10-20T09:00:00.000Z" };

/** Dana's person scope: a note kept, one rewritten, one retired, one added after the first point. */
async function workspace() {
  const env = testWorkspace({ now: () => clock.now });
  const write = async (n: number, at: string, over: Parameters<typeof itemFor>[1] = {}) => {
    clock.now = at;
    const { data } = await env.client.POST("/api/v1/items", {
      body: { actor: { ...dana, source: "user" }, item: itemFor(n, over) },
    });
    expect(data?.event.decision, data?.event.reason).toBe("allow");
  };
  await write(1, "2026-10-20T09:00:00.000Z", { content: "kept" });
  await write(2, "2026-10-20T09:00:00.000Z", { content: "first take" });
  await write(3, "2026-10-20T09:00:00.000Z", { content: "to be retired" });
  await write(2, "2026-10-22T09:00:00.000Z", { content: "second take", version: 2 });
  await write(3, "2026-10-22T09:00:00.000Z", {
    content: "to be retired",
    version: 2,
    status: "retired",
  });
  await write(4, "2026-10-22T09:00:00.000Z", { content: "added later" });
  clock.now = "2026-10-29T12:00:00.000Z";
  return env;
}

const FROM = { at: "2026-10-21T00:00:00.000Z" };

describe("POST /diff (card E8.10)", () => {
  it("answers a member with the added, removed and changed items and their counts", async () => {
    const { client } = await workspace();
    const { data, response } = await client.POST("/api/v1/diff", {
      body: { actor: dana, scope: "person:dana", from: FROM },
    });
    expect(response.status).toBe(200);
    const diff = C.ScopeDiff.parse(data);
    expect(diff.counts).toEqual({ added: 1, removed: 1, changed: 1, unchanged: 1 });
    expect(diff.entries.map((e) => [e.change, e.item_id, e.cause])).toEqual([
      ["added", itemFor(4).id, "absent"],
      ["removed", itemFor(3).id, "not-active"],
      ["changed", itemFor(2).id, null],
    ]);
    // `to` defaulted to the server's clock.
    expect(diff.to?.point).toEqual({ at: "2026-10-29T12:00:00.000Z" });
    expect(JSON.stringify(diff)).not.toContain("to be retired");
  });

  it("defaults `from` to a day before the server's clock", async () => {
    const { client } = await workspace();
    const { data } = await client.POST("/api/v1/diff", {
      body: { actor: dana, scope: "person:dana" },
    });
    expect(data?.from?.point).toEqual({ at: "2026-10-28T12:00:00.000Z" });
    expect(data?.counts).toEqual({ added: 0, removed: 0, changed: 0, unchanged: 3 });
  });

  it("refuses a viewer who may not read the scope alike, whatever the scope holds, and appends nothing", async () => {
    const { client, workspace: w } = await workspace();
    const logged = w.plane.events().length;
    const answers = [];
    for (const scope of ["person:dana", "person:nobody"]) {
      const { data, response } = await client.POST("/api/v1/diff", {
        body: { actor: eve, scope, from: FROM },
      });
      expect(response.status).toBe(200);
      answers.push(JSON.stringify(data).replaceAll(scope, "<scope>"));
      expect(data?.answered).toBe(false);
    }
    expect(answers[0]).toBe(answers[1]);
    await client.POST("/api/v1/diff", { body: { actor: dana, scope: "person:dana", from: FROM } });
    expect(w.plane.events()).toHaveLength(logged);
  });

  it("answers 400 for a point after the clock, a seq past the last event, or a malformed point", async () => {
    const { client } = await workspace();
    for (const to of [{ at: "2026-11-01T00:00:00.000Z" }, { seq: 99 }]) {
      const { response, error } = await client.POST("/api/v1/diff", {
        body: { actor: dana, scope: "person:dana", to },
      });
      expect(response.status).toBe(400);
      expect(error).toMatchObject({ error: { code: "invalid_call" } });
    }
    const bad = await client.POST("/api/v1/diff", {
      body: {
        actor: dana,
        scope: "person:dana",
        to: { seq: 1, at: "2026-10-21T00:00:00.000Z" },
      } as never,
    });
    expect(bad.response.status).toBe(400);
  });
});

describe("POST /events pages a move out from the whole log (second verification of card E8.10, V2-4)", () => {
  it("shows frank the move out of team:core though the item's earlier version lies before the page", async () => {
    const env = testWorkspace({ now: () => clock.now });
    const owner = {
      id: "person:dana",
      level: "person" as const,
      memberships: ["person:dana", "team:core", "team:b", "team:c"],
      source: "user" as const,
    };
    const frank = { id: "person:frank", level: "person" as const, memberships: ["team:core"] };
    const moves: [number, string, number][] = [
      [1, "team:core", 1],
      [2, "team:b", 1],
      [1, "team:b", 2],
      [1, "team:core", 3],
      [1, "team:c", 4],
    ];
    for (const [n, scope, version] of moves) {
      clock.now = `2026-10-2${version}T09:00:00.000Z`;
      const { data } = await env.client.POST("/api/v1/items", {
        body: { actor: owner, item: itemFor(n, { scope, owner: owner.id, version }) },
      });
      expect(data?.event.decision, data?.event.reason).toBe("allow");
    }
    clock.now = "2026-10-29T12:00:00.000Z";
    const page = async (after: number) => {
      const { data } = await env.client.POST("/api/v1/events", { body: { actor: frank, after } });
      return (data?.events ?? []).map((e) => [e.seq, e.policy_id, e.scope_from, e.scope_to]);
    };
    const moveOut = [2, "engram/timeline/moved-out", "team:core", null];
    expect((await page(0)).map((e) => e[0])).toEqual([2, 3, 4]);
    expect((await page(1))[0]).toEqual(moveOut);
    expect((await page(0))[2]).toEqual([4, "engram/timeline/moved-out", "team:core", null]);
  });
});

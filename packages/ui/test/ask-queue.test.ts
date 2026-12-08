// Card TW16 below the browser: the inspector's queue (Queue.tsx) shows a
// question asked of the viewer apart from a held write, from the `ask` core
// gives its owner alone, and answers it (POST /approvals/answer) or declines
// it (POST /approvals/refuse) through the generated client in process. The
// question is sent in process (POST /twin/ask-person refuses a self-asserted
// asker, as the inspector's loopback actor is).
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import { migrate, openSqlite, type Policy, parsePolicy } from "@engram/core";
import { createApp, workspaceOf } from "@engram/server";
import { describe, expect, it } from "vitest";
import type { Actor } from "../src/api/index.ts";
import { answerRequest, fetchApprovals, refuseRequest } from "../src/data.ts";
import { clientOf, PORT, TWIN_PROFILE } from "./workspace.ts";

const NOW = "2026-12-06T10:00:00.000Z";
const twin = parsePolicy(readFileSync(TWIN_PROFILE, "utf8"), TWIN_PROFILE);
/** The twin profile with a person route: the owner answers, within a day. */
const ROUTED: Policy = {
  ...twin,
  id: "fixture.twin-asks",
  approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 86_400 }] },
};
const person = (name: string, extra: string[] = []): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...extra],
  source: "user",
});
const DANA = person("dana");
const SAM = person("sam");
const HR = person("hr", ["person:dana"]);

async function workspace() {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const ws = workspaceOf(
    {
      db,
      adapter: createFakeAdapter(),
      policy: ROUTED,
      newId: () => `01940000-0000-7000-8000-2${String(++n).padStart(11, "0")}`,
    },
    { viewer: DANA },
  );
  const app = createApp(ws, { port: PORT, now: () => NOW });
  const asked = await ws.plane.askPerson(SAM, DANA.id, "When does the freeze start?", NOW);
  // A held write of Dana's own beside it: a candidate in her scope.
  const held = await ws.plane.write(
    DANA,
    {
      id: "01940000-0000-7000-8000-000000000001",
      class: "semantic",
      scope: DANA.id,
      owner: DANA.id,
      content: "a held note of dana's",
      provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
      confidence: 0.9,
      valid_from: NOW,
      valid_to: null,
      ttl: null,
      grants: [],
      version: 1,
      lineage: [],
      status: "candidate",
      store_ref: null,
      schema_version: 1,
    },
    NOW,
  );
  expect(held.event.decision).toBe("allow");
  return { ws, client: clientOf(app), askId: asked.ask_id as string };
}

describe("the queue's questions (card TW16)", () => {
  it("shows the owner the question apart from her held write, and another member neither", async () => {
    const { client, askId } = await workspace();
    const { requests } = await fetchApprovals(client, DANA);
    const asks = requests.filter((r) => r.ask !== undefined);
    const writes = requests.filter((r) => r.ask === undefined);
    expect(asks.map((r) => [r.item_id, r.ask, r.may_decide])).toEqual([
      [askId, { asker: SAM.id, question: "When does the freeze start?", held: null }, true],
    ]);
    expect(writes.map((r) => r.item_id)).toEqual(["01940000-0000-7000-8000-000000000001"]);
    expect(JSON.stringify(writes)).not.toContain('"ask"');
    const hr = (await fetchApprovals(client, HR)).requests;
    expect(hr.some((r) => r.item_id === askId)).toBe(false);
  });

  it("answers with a note the asker reads, or declines with a reply", async () => {
    const first = await workspace();
    const [q] = (await fetchApprovals(first.client, DANA)).requests.filter((r) => r.ask);
    const a = await answerRequest(
      first.client,
      DANA,
      q as never,
      { note: "On the 15th." },
      "2026-12-09T00:00:00.000Z",
    );
    expect(a.outcome).toBe("answered");
    const read = await first.ws.plane.readById(SAM, a.answer_id as string, { at: NOW });
    expect(read.items.map((i) => i.content)).toEqual(["On the 15th."]);

    const second = await workspace();
    const [r] = (await fetchApprovals(second.client, DANA)).requests.filter((x) => x.ask);
    const d = await refuseRequest(second.client, DANA, r as never, "ask Lee");
    expect([d.event.op, d.event.policy_id]).toEqual(["retire", "engram/approval/refused"]);
    expect((await second.ws.plane.asks(SAM, NOW))[0]?.reply).toBe("ask Lee");
  });
});

// Card TW18 below the browser: the queue's Held answers section
// (HeldAnswers.tsx) through the generated client in process. Dana marks her
// expertise facet review-first (POST /twin/hold/mark); Sam and Kim ask her
// twin and her agent's answers, citing her expertise, are held. Dana alone
// sees them (POST /twin/held) with their askers, texts and citations; she
// releases Sam's (POST /twin/held/release), a stale pin refused first; she
// edits Kim's (POST /twin/held/edit), which stays held at its next version,
// then declines it (POST /approvals/refuse); and she clears her mark (POST
// /twin/hold/unmark). The approval list marks each held request a hold, so
// the queue offers it no Approve.
import { readFileSync } from "node:fs";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor as CoreActor,
  migrate,
  openSqlite,
  type Policy,
  parsePolicy,
  twinDeliveries,
  twinEvidence,
} from "@engram/core";
import { createApp, workspaceOf } from "@engram/server";
import { describe, expect, it } from "vitest";
import type { Actor } from "../src/api/index.ts";
import {
  declineHeld,
  editHeld,
  fetchApprovals,
  fetchHeldAnswers,
  fetchHoldMarks,
  heldBody,
  markHold,
  releaseHeld,
  unmarkHold,
} from "../src/data.ts";
import { clientOf, PORT, TWIN_PROFILE } from "./workspace.ts";

const NOW = "2026-12-09T10:00:00.000Z";
const twin = parsePolicy(readFileSync(TWIN_PROFILE, "utf8"), TWIN_PROFILE);
/** The twin profile with a person route naming the owner: holds need one. */
const ROUTED: Policy = {
  ...twin,
  id: "fixture.twin-holds",
  approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 7 * 86_400 }] },
};
const person = (name: string): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`],
  source: "user",
});
const DANA = person("dana");
const SAM = person("sam");
const KIM = person("kim");
const EXPERTISE = "01950000-0000-7000-8000-000000000001";

async function workspace() {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const ws = workspaceOf(
    {
      db,
      adapter: createFakeAdapter(),
      policy: ROUTED,
      newId: () => `01950000-0000-7000-8000-2${String(++n).padStart(11, "0")}`,
    },
    { viewer: DANA },
  );
  const app = createApp(ws, { port: PORT, now: () => NOW });
  const client = clientOf(app);
  const wrote = await ws.plane.write(
    DANA as CoreActor,
    {
      id: EXPERTISE,
      class: "semantic",
      scope: DANA.id,
      owner: DANA.id,
      content: {
        facet: "expertise",
        key: "languages",
        value: "Rust and <b>TypeScript</b> for the payments rewrite",
      },
      provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
      confidence: 0.9,
      valid_from: "2026-11-01T00:00:00Z",
      valid_to: null,
      ttl: null,
      grants: [SAM.id, KIM.id].map((to) => ({
        to,
        class: "semantic" as const,
        mode: "read" as const,
        expires: "2027-03-01T00:00:00Z",
      })),
      version: 1,
      lineage: [],
      status: "active",
      store_ref: null,
      schema_version: 1,
    },
    "2026-11-16T00:00:00Z",
  );
  expect(wrote.event.decision).toBe("allow");
  const marked = await markHold(client, DANA, { facet: "expertise" });
  expect(marked.decision).toBe("allow");
  const answer = async (asker: Actor) => {
    const ask = await twinEvidence(
      ws.plane,
      asker as CoreActor,
      DANA.id,
      "the payments rewrite",
      "2026-12-09T09:00:00Z",
    );
    const { data } = await client.POST("/api/v1/twin/answer", {
      body: {
        actor: { ...DANA, source: "model" },
        read_id: ask.evidence.read_id,
        reply: { answer: `Dana's twin: the payments rewrite uses <b>Rust</b> [${EXPERTISE}].` },
        model: "scripted/scripted-1",
      },
    });
    expect(data?.outcome).toBe("held");
    return data?.item_id as string;
  };
  return { ws, client, toSam: await answer(SAM), toKim: await answer(KIM) };
}

describe("the queue's held answers (card TW18)", () => {
  it("shows Dana each held answer with its asker, text, citations and mark; no one else any", async () => {
    const { client, toSam, toKim } = await workspace();
    const { answered, person: whose, held } = await fetchHeldAnswers(client, DANA);
    expect([answered, whose]).toEqual([true, DANA.id]);
    expect(held.map((h) => [h.item_id, h.asker, h.state, h.may_decide])).toEqual([
      [toSam, SAM.id, "pending", true],
      [toKim, KIM.id, "pending", true],
    ]);
    const [sam] = held;
    expect(sam?.text).toContain("has not reviewed it");
    expect(sam?.citations).toEqual([
      {
        item_id: EXPERTISE,
        content: {
          facet: "expertise",
          key: "languages",
          value: "Rust and <b>TypeScript</b> for the payments rewrite",
        },
      },
    ]);
    expect(sam?.marks.map((m) => [m.target, m.facet])).toEqual([["facet", "expertise"]]);
    // The edit box takes the prose without its label, its citation kept.
    const body = heldBody(sam?.text ?? null);
    expect(body).not.toContain("has not reviewed it");
    expect(body).toContain(`[${EXPERTISE}]`);
    expect(heldBody("no label here\n\nsecond paragraph")).toBe("no label here\n\nsecond paragraph");
    // Sam sees none of Dana's held answers.
    expect((await fetchHeldAnswers(client, SAM)).held).toEqual([]);
    // The approval list marks each a hold, which the queue offers no Approve.
    const { requests } = await fetchApprovals(client, DANA);
    expect(
      requests.filter((r) => r.hold !== undefined).map((r) => [r.item_id, r.hold?.asker]),
    ).toEqual([
      [toSam, SAM.id],
      [toKim, KIM.id],
    ]);
  });

  it("releases Sam's at the version shown, a stale pin refused first; Sam receives the text", async () => {
    const { ws, client, toSam } = await workspace();
    const sam = (await fetchHeldAnswers(client, DANA)).held[0];
    if (sam === undefined) throw new Error("no held answer");
    const stale = await releaseHeld(client, DANA, { ...sam, version: sam.version + 1 });
    expect([stale.outcome, stale.event.policy_id]).toEqual(["denied", "engram/approval/stale"]);
    const released = await releaseHeld(client, DANA, sam);
    expect(released.outcome).toBe("released");
    expect(released.event).toMatchObject({ op: "write", decision: "allow", item_id: toSam });
    const after = (await fetchHeldAnswers(client, DANA)).held[0];
    expect([after?.state, after?.closed_by]).toEqual(["released", released.event.id]);
    expect(after?.text).toContain("reviewed it before it was sent");
    const delivered = twinDeliveries(ws.deps, SAM as CoreActor, NOW);
    expect(delivered.map((d) => d.state)).toEqual(["released"]);
    expect(JSON.stringify(delivered)).not.toContain(toSam);
  });

  it("edits Kim's into Dana's own words, still held at its next version, then declines it", async () => {
    const { ws, client, toKim } = await workspace();
    const kim = (await fetchHeldAnswers(client, DANA)).held[1];
    if (kim === undefined) throw new Error("no held answer");
    const edited = await editHeld(
      client,
      DANA,
      kim,
      `The payments rewrite is in Rust and TypeScript [${EXPERTISE}].`,
    );
    expect(edited.outcome).toBe("edited");
    const now = (await fetchHeldAnswers(client, DANA)).held[1];
    expect([now?.item_id, now?.version, now?.kind, now?.state]).toEqual([
      toKim,
      kim.version + 1,
      "user",
      "pending",
    ]);
    expect(now?.text).toContain("The payments rewrite is in Rust and TypeScript");
    // The version Dana reviewed before the edit is stale now.
    const stale = await declineHeld(client, DANA, DANA.id, kim, "not for sharing");
    expect([stale.decision, stale.event.policy_id]).toEqual(["deny", "engram/approval/stale"]);
    const declined = await declineHeld(client, DANA, DANA.id, now as never, "not for sharing");
    expect(declined.event).toMatchObject({
      op: "retire",
      decision: "allow",
      item_id: toKim,
      policy_id: "engram/approval/refused",
    });
    expect((await fetchHeldAnswers(client, DANA)).held[1]?.state).toBe("denied");
    const toKimDelivered = twinDeliveries(ws.deps, KIM as CoreActor, NOW);
    expect(toKimDelivered.map((d) => [d.state, d.text])).toEqual([["refused", null]]);
    expect(JSON.stringify(toKimDelivered)).not.toContain("not for sharing");
  });

  it("lists Dana's marks, sets one on an asker and every answer, and clears each", async () => {
    const { client } = await workspace();
    const before = await fetchHoldMarks(client, DANA);
    expect(before.marks.map((m) => [m.target, m.facet, m.asker])).toEqual([
      ["facet", "expertise", null],
    ]);
    const asker = await markHold(client, DANA, { asker: SAM.id });
    const all = await markHold(client, DANA, { all: true });
    expect([asker.decision, all.decision]).toEqual(["allow", "allow"]);
    expect((await fetchHoldMarks(client, DANA)).marks.map((m) => m.target)).toEqual([
      "facet",
      "asker",
      "all",
    ]);
    for (const m of (await fetchHoldMarks(client, DANA)).marks) {
      const cleared = await unmarkHold(client, DANA, m.id);
      expect([cleared.decision, cleared.event.policy_id]).toEqual(["allow", "engram/hold/unmark"]);
    }
    expect((await fetchHoldMarks(client, DANA)).marks).toEqual([]);
    // A mark Dana does not hold is refused as one the log never held.
    const unknown = await unmarkHold(client, DANA, "01950000-0000-7000-8000-999999999999");
    expect([unknown.decision, unknown.event.policy_id]).toEqual(["deny", "engram/hold/unknown"]);
    // Sam's marks are his own: Dana's are never shown to him.
    expect((await fetchHoldMarks(client, SAM)).marks).toEqual([]);
  });
});

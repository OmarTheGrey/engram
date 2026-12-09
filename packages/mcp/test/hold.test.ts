// Card TW18 over MCP (ADR 0053 as card TW18 amends it): hold for the owner
// before an answer leaves, on the agent profile's twin toolset. dana's agent,
// under her delegated authority (the lead's rule of 2026-12-09), marks sam's
// asks review-first with twin_hold; sam asks dana's twin (core's twinEvidence
// in process); the agent's answer through twin_answer is held; twin_held
// lists it, its text and citations only inside the memory tag; a release,
// an edit and a decline each go through core's plan and a confirm token,
// pinned to the version the plan showed, attested as delegated, and leave
// dana a notice on card TW62's list (ADR 0071): each is a person act on
// core's plan (POST /acts/plan), its event ending with core's clause, a mark
// and its clearing too. sam's twin_delivered then shows the
// released text, or the one refusal. memory_approvals carries the held
// answer's text only in the tag, and memory_approve on it is refused by the
// plane (engram/hold/promote) with a next line naming twin_held. A token
// whose plan moved on is refused, and clearing a mark takes its own token.
import { type Actor, loadPreset, type Policy, twinDeliveries, twinEvidence } from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import { attestations, createApp } from "@engram/server";
import { describe, expect, it } from "vitest";
import { agentTools } from "../src/agent/profile.ts";
import {
  type AgentWorkspace,
  agentClient,
  agentWorkspace,
  DANA_X,
  SAM,
  TEAM_ITEM,
} from "./agent-helpers.ts";
import { NOW } from "./helpers.ts";

const ROUTED: Policy = {
  ...loadPreset("medium"),
  approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 86_400 }] },
};
const QUESTION = "When does the team ship?";
const CITED = `Dana's twin: according to the team's note, the team ships on Thursdays [${TEAM_ITEM}].`;
const EDITED = `Dana's twin: the team's note says it ships on Thursdays, after review [${TEAM_ITEM}].`;
const SAM_ASKER: Actor = { ...SAM };

/** The next: line of an item id that is no held answer of dana's (card TW18's fix pass). */
const HELD_UNKNOWN_NEXT =
  "the item id names no held answer of your person's twin; twin_held with no item_id lists your person's held answers; act only on one of their item ids.";

const nextOf = (text: string) => text.split("\n").find((l) => l.startsWith("next: ")) ?? "";

/** dana's agent, a mark on sam's asks, and a helper that makes one held answer. */
async function marked() {
  const ws = await agentWorkspace(ROUTED);
  const dana = await agentClient(ws);
  // Card TW18 folded into card TW62: a mark the agent sets for dana is a person act on core's plan.
  const plan = await dana.call("twin_hold", { asker: SAM.id });
  expect(plan.structured.outcome, plan.text).toBe("plan");
  expect(String(plan.structured.plan)).toBe(`hold for review answers to ${SAM.id} of ${DANA_X.id}`);
  const mark = await dana.call("twin_hold", { asker: SAM.id, confirm: plan.structured.confirm });
  expect(mark.isError, mark.text).toBe(false);
  const hold = async () => {
    const ask = await twinEvidence(ws.workspace.plane, SAM_ASKER, DANA_X.id, QUESTION, NOW);
    const answered = await dana.call("twin_answer", {
      read_id: ask.evidence.read_id,
      answer: CITED,
      model: "anthropic/claude-sonnet",
    });
    expect(answered.structured.outcome, answered.text).toBe("hold");
    return { readId: ask.evidence.read_id, itemId: String(answered.structured.item_id) };
  };
  return { ws, dana, mark, hold };
}

const methodOf = (ws: AgentWorkspace, eventId: string) =>
  attestations(ws.raw).find((a) => a.event_id === eventId)?.method;

/** dana's notices on card TW62's list: the act and the first event of each. */
const noticesOf = async (ws: AgentWorkspace) =>
  (await ws.workspace.plane.notices(DANA_X, NOW)).notices.map((n) => [n.act, n.id]);

describe("the hold tools (card TW18)", () => {
  it("lists three tools in the twin toolset, each on its routes' side", () => {
    const tools = agentTools({ toolsets: ["twin"] }).filter((t) =>
      ["twin_hold", "twin_held", "twin_delivered"].includes(t.name),
    );
    expect(tools.map((t) => [t.name, t.toolset, t.acts])).toEqual([
      ["twin_hold", "twin", "authority"],
      ["twin_held", "twin", "authority"],
      ["twin_delivered", "twin", "content"],
    ]);
    expect(tools.find((t) => t.name === "twin_delivered")?.annotations.readOnlyHint).toBe(true);
    expect(tools.find((t) => t.name === "twin_held")?.annotations.destructiveHint).toBe(true);
  });

  it("marks an asker review-first under delegated authority, attested so, with a notice; the list shows it", async () => {
    const { ws, dana, mark } = await marked();
    const event = mark.structured.event as { id: string; policy_id: string; actor: string };
    expect(event).toMatchObject({ policy_id: "engram/hold/mark", actor: DANA_X.id });
    expect(methodOf(ws, event.id)).toBe("delegated");
    expect(mark.structured.notice).toBe(event.id);
    expect(await noticesOf(ws)).toEqual([["hold-mark", event.id]]);
    expect(mark.text).toContain("notice");
    const listed = await dana.call("twin_hold");
    expect(listed.isError).toBe(false);
    expect(listed.text).toContain(`answers to ${SAM.id}`);
    expect(listed.structured.marks).toEqual([
      expect.objectContaining({ target: "asker", asker: SAM.id, agent: true }),
    ]);
    // The same mark again is unchanged: nothing appended.
    const before = ws.workspace.plane.events().length;
    const plan = await dana.call("twin_hold", { asker: SAM.id });
    const again = await dana.call("twin_hold", { asker: SAM.id, confirm: plan.structured.confirm });
    expect(again.structured).toMatchObject({ decision: "allow", unchanged: true });
    expect(ws.workspace.plane.events()).toHaveLength(before);
  });

  it("refuses a mark under a policy with no approval route, and two targets at once", async () => {
    const { call } = await agentClient(await agentWorkspace());
    const plan = await call("twin_hold", { all: true });
    const off = await call("twin_hold", { all: true, confirm: plan.structured.confirm });
    expect(off.isError).toBe(true);
    expect(off.text).toContain("engram/approval/off");
    const both = await call("twin_hold", { all: true, asker: SAM.id });
    expect(both.structured.outcome).toBe("invalid");
  });

  it("holds the answer; twin_held lists it, its text only in the memory tag; memory_approvals likewise, and memory_approve is refused toward twin_held", async () => {
    const { ws, dana, hold } = await marked();
    const { itemId, readId } = await hold();
    const listed = await dana.call("twin_held");
    expect(listed.isError).toBe(false);
    const held = listed.structured.held as Record<string, unknown>[];
    expect(held).toEqual([
      expect.objectContaining({
        item_id: itemId,
        version: 1,
        read_id: readId,
        asker: SAM.id,
        state: "pending",
        cited_item_ids: [TEAM_ITEM],
        may_decide: true,
        text_withheld: true,
      }),
    ]);
    expect(JSON.stringify(listed.structured)).not.toContain("Thursdays");
    const tag = listed.text.slice(listed.text.indexOf("<engram:memory"));
    expect(tag).toContain("ships on Thursdays");
    expect(tag).toContain("The team ships on Thursdays.");

    const queue = await dana.call("memory_approvals");
    const request = (queue.structured.requests as Record<string, unknown>[]).find(
      (r) => r.item_id === itemId,
    ) as { hold: { text: unknown; asker: string } };
    expect(request.hold).toMatchObject({ asker: SAM.id, text: null });
    expect(JSON.stringify(queue.structured)).not.toContain("Thursdays");
    expect(queue.text).toContain("twin_held releases, edits or declines one");

    const before = ws.workspace.plane.events().length;
    const approve = await dana.call("memory_approve", {
      item_id: itemId,
      to: DANA_X.id,
      reviewed_version: 1,
    });
    // No plan: the plane refuses it at once.
    expect(approve.structured.outcome).toBe("deny");
    expect(approve.text).toContain("engram/hold/promote");
    expect(nextOf(approve.text)).toContain("twin_held");
    expect(
      ws.workspace.plane
        .events()
        .slice(before)
        .map((e) => e.policy_id),
    ).toEqual(["engram/hold/promote"]);
  });

  it("releases through the plan and its token: delivered to sam, attested delegated, with a notice; twin_delivered shows it to sam", async () => {
    const { ws, dana, hold } = await marked();
    const { itemId } = await hold();
    const plan = await dana.call("twin_held", { item_id: itemId, act: "release" });
    expect(plan.structured.outcome).toBe("plan");
    expect(String(plan.structured.plan)).toContain(`release held answer ${itemId} v1 to ${SAM.id}`);
    expect(String(plan.structured.plan)).toContain("ships on Thursdays");
    const done = await dana.call("twin_held", {
      item_id: itemId,
      act: "release",
      confirm: plan.structured.confirm,
    });
    expect(done.isError, done.text).toBe(false);
    expect(done.structured).toMatchObject({
      decision: "allow",
      act: "release",
      held_outcome: "released",
      version: 2,
    });
    expect(methodOf(ws, String(done.structured.event_id))).toBe("delegated");
    expect(done.structured.notice).toBe(done.structured.event_id);
    expect((await noticesOf(ws)).map(([act]) => act)).toEqual(["hold-mark", "hold-release"]);
    expect(done.text).toContain("twin_delivered");
    // Card TW18's fix pass: the agent released it, so it is labelled and
    // stamped as the agent's release, never as the person's review.
    expect(String(plan.structured.plan)).toContain("your person has not reviewed");
    expect(String(done.structured.label)).toContain("'s agent released it under");
    expect(String(done.structured.label)).toContain("has not reviewed it.");
    expect(done.structured.stamp).toMatchObject({ owner_reviewed: false, review_by: "agent" });

    const deliveries = twinDeliveries(ws.workspace.deps, SAM, NOW);
    expect(deliveries).toEqual([expect.objectContaining({ person: DANA_X.id, state: "released" })]);
    expect(deliveries[0]?.text).toContain("ships on Thursdays");

    const sam = await agentClient(ws, SAM);
    const got = await sam.call("twin_delivered");
    expect(got.isError).toBe(false);
    expect(got.structured.deliveries).toEqual([
      expect.objectContaining({
        person: DANA_X.id,
        state: "released",
        text_withheld: true,
        stamp: expect.objectContaining({ owner_reviewed: false, review_by: "agent" }),
      }),
    ]);
    expect(JSON.stringify(got.structured)).not.toContain("Thursdays");
    expect(got.text.slice(got.text.indexOf("<engram:memory"))).toContain("ships on Thursdays");
    // The held answer is closed: listed as released, no longer decidable.
    const after = (await dana.call("twin_held")).structured.held as Record<string, unknown>[];
    expect(after[0]).toMatchObject({ state: "released", may_decide: false });
  });

  it("edits, then releases the edit: each plan pinned to the version it showed", async () => {
    const { ws, dana, hold } = await marked();
    const { itemId } = await hold();
    const args = { item_id: itemId, act: "edit", answer: EDITED, model: "anthropic/claude-sonnet" };
    const plan = await dana.call("twin_held", args);
    expect(String(plan.structured.plan)).toContain(`edit held answer ${itemId} v1 to ${SAM.id}`);
    const edited = await dana.call("twin_held", { ...args, confirm: plan.structured.confirm });
    expect(edited.isError, edited.text).toBe(false);
    expect(edited.structured).toMatchObject({ held_outcome: "edited", version: 2 });
    expect(methodOf(ws, String(edited.structured.event_id))).toBe("delegated");
    expect(edited.structured.notice).toBe(edited.structured.event_id);
    const release = await dana.call("twin_held", { item_id: itemId, act: "release" });
    expect(String(release.structured.plan)).toContain(`release held answer ${itemId} v2`);
    const done = await dana.call("twin_held", {
      item_id: itemId,
      act: "release",
      confirm: release.structured.confirm,
    });
    expect(done.structured).toMatchObject({ held_outcome: "released", version: 3 });
    const [delivered] = twinDeliveries(ws.workspace.deps, SAM, NOW);
    expect(delivered?.text).toContain("after review");
  });

  it("the fold review: an edit's plan names its gaps; changing them after the plan is refused, and nothing changes", async () => {
    const { ws, dana, hold } = await marked();
    const { itemId } = await hold();
    const args = { item_id: itemId, act: "edit", answer: EDITED, model: "m/x" };
    const plain = await dana.call("twin_held", args);
    const gapped = await dana.call("twin_held", { ...args, gaps: ["When does the team ship?"] });
    expect(plain.structured.outcome).toBe("plan");
    expect(gapped.structured.plan).not.toBe(plain.structured.plan);
    const before = ws.workspace.plane.events().length;
    const r = await dana.call("twin_held", {
      ...args,
      gaps: ["When does the team ship?"],
      confirm: plain.structured.confirm,
    });
    expect(r.isError).toBe(true);
    expect(ws.workspace.plane.events()).toHaveLength(before);
    const listed = (await dana.call("twin_held")).structured.held as Record<string, unknown>[];
    expect(listed[0]).toMatchObject({ version: 1, state: "pending" });
  });

  it("an edit that cites nothing is refused, and nothing changes", async () => {
    const { dana, hold } = await marked();
    const { itemId } = await hold();
    const args = {
      item_id: itemId,
      act: "edit",
      answer: "Dana's twin thinks they ship early.",
      model: "m/x",
    };
    const plan = await dana.call("twin_held", args);
    const r = await dana.call("twin_held", { ...args, confirm: plan.structured.confirm });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("engram/hold/uncited");
    expect(nextOf(r.text)).toContain("cite the evidence");
    const listed = (await dana.call("twin_held")).structured.held as Record<string, unknown>[];
    expect(listed[0]).toMatchObject({ version: 1, state: "pending" });
  });

  it("refuses a token whose plan moved on: a release planned at v1 after an edit to v2", async () => {
    const { ws, dana, hold } = await marked();
    const { itemId } = await hold();
    const stale = await dana.call("twin_held", { item_id: itemId, act: "release" });
    const edit = { item_id: itemId, act: "edit", answer: EDITED, model: "m/x" };
    const editPlan = await dana.call("twin_held", edit);
    await dana.call("twin_held", { ...edit, confirm: editPlan.structured.confirm });
    const before = ws.workspace.plane.events().length;
    const r = await dana.call("twin_held", {
      item_id: itemId,
      act: "release",
      confirm: stale.structured.confirm,
    });
    expect(r.isError).toBe(true);
    expect(r.structured.outcome).toBe("confirm");
    expect(r.text).toContain("changed since it was shown");
    expect(ws.workspace.plane.events()).toHaveLength(before);
    expect(twinDeliveries(ws.workspace.deps, SAM, NOW)).toEqual([]);
  });

  it("declines through the plan and its token: sam is given the one refusal, never the reason, and dana a notice", async () => {
    const { ws, dana, hold } = await marked();
    const { itemId } = await hold();
    const args = { item_id: itemId, act: "decline", reason: "private until Friday" };
    const plan = await dana.call("twin_held", args);
    expect(String(plan.structured.plan)).toContain(`decline held answer ${itemId} v1 to ${SAM.id}`);
    const done = await dana.call("twin_held", { ...args, confirm: plan.structured.confirm });
    expect(done.isError, done.text).toBe(false);
    expect(done.structured).toMatchObject({
      decision: "allow",
      act: "decline",
      policy_id: "engram/approval/refused",
    });
    expect(methodOf(ws, String(done.structured.event_id))).toBe("delegated");
    expect(done.structured.notice).toBe(done.structured.event_id);
    expect((await noticesOf(ws)).map(([act]) => act)).toEqual(["hold-mark", "hold-decline"]);
    const sam = await agentClient(ws, SAM);
    const got = await sam.call("twin_delivered");
    // Card TW18's fix pass: a refusal names no event, as an expiry does not.
    expect(got.structured.deliveries).toEqual([
      expect.objectContaining({ person: DANA_X.id, state: "refused", delivery_id: null }),
    ]);
    expect(got.text).not.toContain("Friday");
    expect(got.text).toContain("the twin gives no answer");
  });

  it("an id that is no held answer of dana's plans and answers as unknown", async () => {
    const { dana } = await marked();
    const missing = TEAM_ITEM;
    const plan = await dana.call("twin_held", { item_id: missing, act: "release" });
    expect(String(plan.structured.plan)).toContain("unknown id");
    const r = await dana.call("twin_held", {
      item_id: missing,
      act: "release",
      confirm: plan.structured.confirm,
    });
    expect(r.structured.outcome).toBe("unknown");
    expect(r.text).toContain("engram/hold/unknown");
    const line = `next: ${HELD_UNKNOWN_NEXT}`;
    expect(nextOf(r.text)).toBe(line);
    // Listing it by id answers with the same next: line.
    const listed = await dana.call("twin_held", { item_id: missing });
    expect(listed.structured.outcome).toBe("unknown");
    expect(nextOf(listed.text)).toBe(line);
  });

  it("with no read_id, twin_answer_evidence lists an ask whose answer is held apart, awaiting review, toward twin_held", async () => {
    const { dana, hold } = await marked();
    const { readId, itemId } = await hold();
    const listed = await dana.call("twin_answer_evidence");
    expect(listed.isError, listed.text).toBe(false);
    expect(listed.structured.asks).toEqual([]);
    expect(listed.structured.awaiting_review).toEqual([
      expect.objectContaining({ read_id: readId, asker: SAM.id, item_id: itemId, version: 1 }),
    ]);
    expect(listed.text).toContain("Awaiting your person's review, 1, not to be answered again:");
    expect(listed.text).toContain(`- read_id ${readId}: ${SAM.id} at`);
    expect(listed.text).toContain(`its answer is held as ${itemId} v1`);
    expect(listed.text).toContain("twin_held lists them and releases, edits or declines one");
    expect(listed.text).not.toContain("Thursdays");
  });

  it("clearing a mark takes its own plan and token, and leaves a notice", async () => {
    const { ws, dana, mark } = await marked();
    const markId = (mark.structured.mark as { id: string; plan: string }).id;
    const corePlan = (mark.structured.mark as { plan: string }).plan;
    const plan = await dana.call("twin_hold", { clear: markId });
    expect(plan.structured.outcome).toBe("plan");
    expect(String(plan.structured.plan)).toContain(corePlan);
    // Without its token nothing is cleared.
    const wrong = await dana.call("twin_hold", { clear: markId, confirm: "token-999" });
    expect(wrong.structured.outcome).toBe("confirm");
    expect((await dana.call("twin_hold")).structured.marks).toHaveLength(1);
    const fresh = await dana.call("twin_hold", { clear: markId });
    const done = await dana.call("twin_hold", { clear: markId, confirm: fresh.structured.confirm });
    expect(done.isError, done.text).toBe(false);
    const event = done.structured.event as { id: string; policy_id: string };
    expect(event.policy_id).toBe("engram/hold/unmark");
    expect(methodOf(ws, event.id)).toBe("delegated");
    expect(done.structured.notice).toBe(event.id);
    expect((await noticesOf(ws)).map(([act]) => act)).toEqual(["hold-mark", "hold-unmark"]);
    expect((await dana.call("twin_hold")).structured.marks).toEqual([]);
  });

  it("under --authority model, a release is refused: the agent's content actor is not the person", async () => {
    const { ws, hold } = await marked();
    const { itemId } = await hold();
    const model = await agentClient(ws, DANA_X, { authority: "model" });
    const plan = await model.call("twin_held", { item_id: itemId, act: "release" });
    const r = await model.call("twin_held", {
      item_id: itemId,
      act: "release",
      confirm: plan.structured.confirm,
    });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("engram/hold/source");
  });

  it("twin_delivered is refused under --insecure-loopback, where the asker is self-asserted", async () => {
    const ws = await agentWorkspace(ROUTED);
    const app = createApp(ws.workspace, {
      port: 7313,
      now: () => NOW,
      auth: { mode: "insecure-loopback" },
    });
    const client = createEngramClient({
      baseUrl: "http://127.0.0.1:7313",
      fetch: async (request) => app.fetch(request),
    });
    const sam = await agentClient(ws, SAM, { client });
    const r = await sam.call("twin_delivered");
    expect(r.isError).toBe(true);
    expect(r.structured.outcome).toBe("deny");
  });
});

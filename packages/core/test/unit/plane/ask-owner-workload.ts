// The workload of card TW16's byte-for-byte case (its Guard): a run through
// the real Plane under a policy with an approval block, with no ask in it.
// Its answers and events were written to ask-owner.golden.json by the base's
// code, at origin/post-dogfood 3738f748 (before card TW16 changed anything),
// with only this file present; the acceptance test runs it again on the
// card's code and compares the two byte for byte. It touches every path the
// card changes: the approval queue (held writes, a gate ask, a widening, an
// approval, a refusal of each kind, a rewrite, an expiry by sweep and by an
// attempt, a closed version asked again), Plane.approvals as the owner, an
// approver and a member who decides nothing, the promotion gate, the write
// gate's refusals, a grant change, and an offboarding that erases a person
// scope holding a candidate. It uses only what the base exports, so the
// golden can be made again from any commit before the card.
import type { Actor } from "../../../src/actor.ts";
import { approvalQueue } from "../../../src/plane/approvals.ts";
import { offboard } from "../../../src/plane.ts";
import type { MemoryItem, Policy } from "../../../src/schema.ts";
import { fresh, id, item, testPolicy } from "./helpers.ts";

export const T1 = "2026-11-10T09:00:00Z";
export const T2 = "2026-11-10T09:30:00Z";
export const T3 = "2026-11-10T11:00:00Z";
export const T4 = "2026-11-12T09:00:00Z";

const user = (name: string, memberships: string[]): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, ...memberships],
  source: "user",
});
export const omar = user("omar", ["team:platform", "org"]);
export const ada = user("ada", ["team:platform", "role:lead", "org"]);
export const bob = user("bob", ["team:platform", "org"]);
export const dana = user("dana", ["team:platform"]);
export const hr = user("hr", ["person:dana"]);

/** Team writes held for review and routed to role:lead for an hour; org widenings to ada; person requests to their owner for a day. */
export const ROUTED: Policy = testPolicy({
  id: "test.routed",
  write: testPolicy().write.map((r) => (r.scope === "team" ? { ...r, requires_review: true } : r)),
  approval: {
    routes: [
      { scope: "team", approvers: ["role:lead"], expires_after: 3600 },
      { scope: "org", approvers: ["person:ada"] },
      { scope: "person", approvers: ["owner"], expires_after: 86400 },
    ],
  },
});

const team = (n: number, over: Partial<MemoryItem> = {}) =>
  item(n, { scope: "team:platform", owner: omar.id, ...over });

/** The run: every answer the card's paths give, and the log, as JSON. */
export async function noAskRun() {
  const { plane, deps } = fresh(ROUTED);
  const out: Record<string, unknown> = {};
  out.w1 = await plane.write(omar, team(1), T1);
  out.w2 = await plane.write(omar, team(2), T1);
  out.w3 = await plane.write(omar, team(3), T1);
  out.w4 = await plane.write(omar, team(4), T1);
  // Dana's own candidate in her person scope, which HR may read.
  out.w5 = await plane.write(
    dana,
    item(5, { scope: dana.id, owner: dana.id, status: "candidate" }),
    T1,
  );
  // An active team item, widened into org by an ask.
  out.w6 = await plane.write(omar, team(6, { status: "active" }), T1);
  out.queueAda1 = await plane.approvals(ada, T2);
  out.queueBob1 = await plane.approvals(bob, T2);
  out.queueHr1 = await plane.approvals(hr, T2);
  out.approve1 = await plane.promote(ada, id(1), "team:platform", T2, {
    review: true,
    reviewedVersion: 1,
  });
  out.selfApprove = await plane.promote(omar, id(2), "team:platform", T2, { review: true });
  out.refuse2 = await plane.refuse(ada, id(2), "not ours to keep", T2);
  out.refuseBob = await plane.refuse(bob, id(3), "no", T2);
  out.refuseUnknown = await plane.refuse(ada, id(99), "no", T2);
  out.rewrite3 = await plane.write(omar, team(3, { content: "fact number 3, revised" }), T2);
  out.widen6 = await plane.promote(omar, id(6), "org", T2);
  out.refuseWiden = await plane.refuse(ada, id(6), "not for the org", T2, { target: "org" });
  out.widenAgain = await plane.promote(ada, id(6), "org", T2, { review: true });
  out.accept5 = await plane.promote(dana, id(5), dana.id, T2);
  out.hrPromote5 = await plane.promote(hr, id(5), dana.id, T2, { review: true });
  out.grant6 = await plane.changeGrants(
    omar,
    id(6),
    { add: [{ to: dana.id, class: "semantic", mode: "read", expires: T4 }] },
    T2,
  );
  out.queueAda2 = await plane.approvals(ada, T3);
  out.lateApprove = await plane.promote(ada, id(4), "team:platform", T3, { review: true });
  out.sweepBob = await plane.expireRequests(bob, "team:platform", T3);
  out.sweepEve = await plane.expireRequests(dana, "role:lead", T3);
  out.w7 = await plane.write(
    dana,
    item(7, { scope: dana.id, owner: dana.id, status: "candidate" }),
    T3,
  );
  out.sweepDana = await plane.expireRequests(dana, dana.id, T4);
  out.queueDana = await plane.approvals(dana, T4);
  out.offboard = await offboard(
    deps,
    { ...dana, memberships: [dana.id, "team:platform"] },
    { person: dana.id, roles: [] },
    T4,
  );
  out.queueAll = approvalQueue(ROUTED, plane.events(), T4);
  out.queueAda3 = await plane.approvals(ada, T4);
  out.events = plane.events();
  return out;
}

export async function noAskGolden(): Promise<string> {
  return `${JSON.stringify(await noAskRun(), null, 2)}\n`;
}

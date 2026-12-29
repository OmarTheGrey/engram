// The policy and actors approval-tables.test.ts and its second process share
// (card GV59d2): episodic items a team corroborates, three confirmations, every
// write held for review.
import type { Actor } from "../../../src/actor.ts";
import type { Policy } from "../../../src/schema.ts";
import { testPolicy } from "./helpers.ts";

export const POLICY: Policy = (() => {
  const base = testPolicy();
  return {
    ...base,
    write: base.write.map((r) => ({
      ...r,
      forbidden_classes: [],
      requires_review: r.scope !== "team",
    })),
    approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 86_400 }] },
  };
})();

export const actor = (name: string): Actor => ({
  id: `person:${name}`,
  level: "person",
  memberships: [`person:${name}`, "team:platform", "team:other"],
  source: "user",
});

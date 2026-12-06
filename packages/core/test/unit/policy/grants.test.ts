// The grant-change gate's pure functions (card E9.4, ADR 0034, proposed):
// grant equality, how a reason names a grant, and the evaluator's order and
// result. The plane's acceptance is test/unit/plane/grants.test.ts.
import { describe, expect, test } from "vitest";
import type { Actor } from "../../../src/plane.ts";
import { WRITE_GRANT_ID } from "../../../src/policy/evaluate.ts";
import {
  evaluateGrantChange,
  GRANT_CHANGE_ID,
  GRANT_OWNER_ID,
  GRANT_SOURCE_ID,
  GRANT_STALE_ID,
  GRANT_STATUS_ID,
  grantText,
  sameGrant,
} from "../../../src/policy/grants.ts";
import type { Grant } from "../../../src/schema.ts";
import { id, item, testPolicy } from "../plane/helpers.ts";

const AT = "2026-11-19T10:00:00Z";
const omar: Actor = {
  id: "person:omar",
  level: "person",
  memberships: ["team:platform"],
  source: "user",
};
const g: Grant = {
  to: "person:sara",
  class: "semantic",
  mode: "read",
  expires: "2026-12-01T00:00:00Z",
};

describe("sameGrant", () => {
  test("compares the expiry as an instant, not as text", () => {
    expect(sameGrant(g, { ...g, expires: "2026-12-01T00:00:00.000Z" })).toBe(true);
    expect(sameGrant(g, { ...g, expires: "2026-12-01T00:00:00.001Z" })).toBe(false);
  });
  test("tells every other field apart, an absent one included", () => {
    expect(sameGrant(g, { ...g, to: "person:ali" })).toBe(false);
    expect(sameGrant(g, { ...g, mode: "read_write" })).toBe(false);
    const { class: _c, ...noClass } = g;
    expect(sameGrant(g, noClass)).toBe(false);
    const { expires: _e, ...noExpiry } = g;
    expect(sameGrant(noExpiry, noExpiry)).toBe(true);
    expect(sameGrant(g, noExpiry)).toBe(false);
  });
});

describe("grantText", () => {
  test("names every field, and what an absent one means", () => {
    expect(grantText(g)).toBe(
      "grant to person:sara (class semantic, mode read, expires 2026-12-01T00:00:00Z)",
    );
    expect(grantText({ to: "agent:pi", mode: "read" })).toBe(
      "grant to agent:pi (class any, mode read, expires never)",
    );
  });
});

describe("evaluateGrantChange", () => {
  const owned = item(1, { owner: omar.id });

  test("an allowed change keeps the other grants first, then the added ones", () => {
    const other = { ...g, to: "person:ali" };
    const d = evaluateGrantChange(
      testPolicy(),
      omar,
      id(1),
      { ...owned, grants: [g, other] },
      { add: [{ ...g, to: "agent:claude-code/*" }], remove: [g] },
      AT,
    );
    expect(d).toMatchObject({ decision: "allow", policy_id: GRANT_CHANGE_ID, visible: true });
    expect(d.grants?.map((x) => x.to)).toEqual(["person:ali", "agent:claude-code/*"]);
    expect(d.reason).toContain("version 1 to 2");
  });

  test("says so when the policy does not honour grants", () => {
    const policy = testPolicy();
    const d = evaluateGrantChange(
      { ...policy, read: { ...policy.read, honour_grants: false } },
      omar,
      id(1),
      owned,
      { add: [g] },
      AT,
    );
    expect(d.decision).toBe("allow");
    expect(d.reason).toContain("does not honour grants");
  });

  test("membership is checked first, then the source, then the owner, then the grants", () => {
    const outsider = { ...omar, memberships: [] };
    expect(
      evaluateGrantChange(testPolicy(), outsider, id(1), owned, { add: [{ ...g, to: "*" }] }, AT),
    ).toMatchObject({ policy_id: GRANT_OWNER_ID, visible: false });
    const agent = { ...omar, id: "person:sara", source: "model" as const };
    expect(
      evaluateGrantChange(testPolicy(), agent, id(1), owned, { add: [{ ...g, to: "*" }] }, AT),
    ).toMatchObject({ policy_id: GRANT_SOURCE_ID, visible: true });
    const sara = { ...omar, id: "person:sara" };
    expect(
      evaluateGrantChange(testPolicy(), sara, id(1), owned, { add: [{ ...g, to: "*" }] }, AT),
    ).toMatchObject({ policy_id: GRANT_OWNER_ID, visible: true });
    expect(
      evaluateGrantChange(testPolicy(), omar, id(1), owned, { add: [{ ...g, to: "*" }] }, AT),
    ).toMatchObject({ policy_id: WRITE_GRANT_ID, grants: null });
  });
});

describe("evaluateGrantChange with the version a change was planned on (card TW12)", () => {
  const owned = item(1, { owner: omar.id, version: 3 });

  test("refuses a change planned on another version, naming both, before any other check of the item", () => {
    const d = evaluateGrantChange(testPolicy(), omar, id(1), owned, { add: [g] }, AT, {
      version: 2,
    });
    expect(d).toMatchObject({
      decision: "deny",
      policy_id: GRANT_STALE_ID,
      grants: null,
      visible: true,
    });
    expect(d.reason).toContain("version 3");
    expect(d.reason).toContain("version 2");
    // A retired item planned on another version is stale first: plan again.
    expect(
      evaluateGrantChange(
        testPolicy(),
        omar,
        id(1),
        { ...owned, status: "retired" },
        { add: [g] },
        AT,
        { version: 2 },
      ).policy_id,
    ).toBe(GRANT_STALE_ID);
    expect(
      evaluateGrantChange(
        testPolicy(),
        omar,
        id(1),
        { ...owned, status: "retired" },
        { add: [g] },
        AT,
        { version: 3 },
      ).policy_id,
    ).toBe(GRANT_STATUS_ID);
  });

  test("decides as without a version when the version matches", () => {
    const at = evaluateGrantChange(testPolicy(), omar, id(1), owned, { add: [g] }, AT, {
      version: 3,
    });
    expect(at).toEqual(evaluateGrantChange(testPolicy(), omar, id(1), owned, { add: [g] }, AT));
    expect(at.policy_id).toBe(GRANT_CHANGE_ID);
  });

  test("says nothing of a version to an actor who may not change the item: membership, source and owner come first", () => {
    const outsider = { ...omar, memberships: [] };
    const hidden = evaluateGrantChange(testPolicy(), outsider, id(1), owned, { add: [g] }, AT, {
      version: 1,
    });
    expect(hidden).toEqual(
      evaluateGrantChange(testPolicy(), outsider, id(1), owned, { add: [g] }, AT),
    );
    expect(hidden.reason).not.toContain("version");
    const agent = { ...omar, source: "model" as const };
    expect(
      evaluateGrantChange(testPolicy(), agent, id(1), owned, { add: [g] }, AT, { version: 1 })
        .policy_id,
    ).toBe(GRANT_SOURCE_ID);
    const sara = { ...omar, id: "person:sara" };
    expect(
      evaluateGrantChange(testPolicy(), sara, id(1), owned, { add: [g] }, AT, { version: 1 })
        .policy_id,
    ).toBe(GRANT_OWNER_ID);
  });
});

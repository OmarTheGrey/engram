// Card TW6: POST /twin/profile over the generated client, in process, under
// the twin profile. The route is core's twinProfile as the actor: the owner's
// profile by facet with what the budget left out, a colleague's with only
// what was granted to it and nothing about the rest, every answer the
// contract's shape, and a call core refuses answered 400 invalid_call.
import { readFileSync } from "node:fs";
import { parsePolicy } from "@engram/core";
import { describe, expect, it } from "vitest";
import * as C from "../src/contract.ts";
import { dana, itemFor, testWorkspace } from "./helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const sam = { id: "person:sam", level: "person" as const, memberships: ["person:sam"] };
const toSam = {
  to: "person:sam",
  class: "semantic",
  mode: "read",
  expires: "2027-01-31T00:00:00.000Z",
};

async function twinWorkspace() {
  const env = testWorkspace({ policy: TWIN, store: true });
  const user = { ...dana, source: "user" as const };
  const facts = [
    itemFor(1, { content: { facet: "identity", key: "name", value: "Dana Ruiz" } }),
    itemFor(2, {
      content: { facet: "expertise", key: "work_skills", value: ["TypeScript"] },
      grants: [toSam],
    }),
    itemFor(3, { content: "Dana keeps a blue mug." }),
  ];
  for (const item of facts) {
    const { data } = await env.client.POST("/api/v1/items", { body: { actor: user, item } });
    expect(data?.event.decision).toBe("allow");
  }
  const guess = itemFor(4, {
    content: { facet: "tone", key: "register", value: "plain and short" },
  });
  const { data } = await env.client.POST("/api/v1/items", {
    body: { actor: { ...dana, source: "model" }, item: guess },
  });
  expect(data?.event.decision).toBe("allow");
  return env;
}

describe("POST /twin/profile", () => {
  it("answers the owner's profile by facet, confirmed apart from guessed, in the contract's shape", async () => {
    const env = await twinWorkspace();
    const { data, response } = await env.client.POST("/api/v1/twin/profile", {
      body: { actor: dana, person: "person:dana" },
    });
    expect(response.status).toBe(200);
    expect(C.TwinProfileResponse.safeParse(data).success).toBe(true);
    const p = data?.profile;
    expect(p?.facets.identity.confirmed.map((e) => e.key)).toEqual(["name"]);
    expect(p?.facets.tone.guessed.map((e) => e.kind)).toEqual(["model"]);
    expect(p?.unfaceted.semantic.map((e) => e.content)).toEqual(["Dana keeps a blue mug."]);
    expect(p?.budget).toMatchObject({ omitted: 0, left_out: [] });
    expect(data?.policy).toBe("profile.twin v1");
    // The store's owner reads: its sweep and adoption ran first, as for /read.
    expect(data?.sync).not.toBeNull();
    expect(env.errors).toEqual([]);
  });

  it("answers a colleague with only the granted fact, and no count of the rest", async () => {
    const env = await twinWorkspace();
    const { data } = await env.client.POST("/api/v1/twin/profile", {
      body: { actor: sam, person: "person:dana", budget: 5 },
    });
    expect(data?.profile.facets.expertise.confirmed).toEqual([]);
    // The count is of sam's own admitted facts, shown to every reader; the list is dana's alone.
    expect(data?.profile.budget).toMatchObject({ limit: 5, omitted: 1, cut: 0, left_out: null });
    const whole = await env.client.POST("/api/v1/twin/profile", {
      body: { actor: sam, person: "person:dana" },
    });
    const p = whole.data?.profile;
    expect(p?.facets.expertise.confirmed.map((e) => e.item_id)).toEqual([itemFor(2).id]);
    const text = JSON.stringify(whole.data);
    for (const n of [1, 3, 4]) expect(text).not.toContain(String(itemFor(n).id));
    expect(text).not.toContain("blue mug");
    // Nothing of the owner's sync is shown to a colleague.
    expect(whole.data?.sync).toBeNull();
  });

  it("refuses a person that is not a person scope and a budget out of range with 400", async () => {
    const env = await twinWorkspace();
    const team = await env.client.POST("/api/v1/twin/profile", {
      body: { actor: dana, person: "team:x" },
    });
    expect(team.response.status).toBe(400);
    expect(team.error).toMatchObject({ error: { code: "invalid_call" } });
    const budget = await env.client.POST("/api/v1/twin/profile", {
      body: { actor: dana, person: "person:dana", budget: 0 },
    });
    expect(budget.response.status).toBe(400);
  });
});

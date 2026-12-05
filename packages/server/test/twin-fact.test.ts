// Card TW7: POST /twin/facts over the generated client, in process, under the
// twin profile with a store. The route is core's writeFact as the actor: the
// person's own write supersedes the slot's fact, a model-sourced write is a
// proposal that waits as a candidate and shows under "waiting for you" in the
// profile with what it would replace, every answer the contract's shape, and
// a call core refuses answered 400 with nothing appended.
import { readFileSync } from "node:fs";
import { parsePolicy } from "@engram/core";
import { describe, expect, it } from "vitest";
import * as C from "../src/contract.ts";
import { dana, testWorkspace } from "./helpers.ts";

const TWIN = parsePolicy(
  readFileSync(new URL("../../pi-package/profiles/twin.yaml", import.meta.url), "utf8"),
  "twin.yaml",
);
const user = { ...dana, source: "user" as const };
const agent = { ...dana, source: "model" as const };
const meetings = (value: string) => ({ facet: "preferences", key: "meetings", value });

describe("POST /twin/facts", () => {
  it("the person's write supersedes; the agent's waits as a proposal the profile shows", async () => {
    const env = testWorkspace({ policy: TWIN, store: true });
    const first = await env.client.POST("/api/v1/twin/facts", {
      body: { actor: user, fact: meetings("mornings"), valid_from: "2026-10-01T00:00:00Z" },
    });
    expect(first.response.status).toBe(200);
    const a = C.TwinFactResponse.parse(first.data);
    expect(a.outcome).toBe("appended");
    expect(a.policy).toBe("profile.twin v1");

    const proposed = C.TwinFactResponse.parse(
      (
        await env.client.POST("/api/v1/twin/facts", {
          body: { actor: agent, fact: meetings("afternoons") },
        })
      ).data,
    );
    expect(proposed.outcome).toBe("proposed");
    expect(proposed.item?.status).toBe("candidate");
    expect(proposed.proposal.line).toBe("- UPDATE::afternoons");
    expect(proposed.closes).toEqual([]);
    expect(proposed.open).toEqual([a.item?.id]);

    const { data } = await env.client.POST("/api/v1/twin/profile", {
      body: { actor: dana, person: "person:dana" },
    });
    const waiting = C.TwinProfileResponse.parse(data).profile.waiting ?? [];
    expect(waiting.map((w) => [w.item_id, w.proposal?.action])).toEqual([
      [proposed.item?.id, "update"],
    ]);
    expect(waiting[0]?.proposal?.replaces.map((r) => r.item_id)).toEqual([a.item?.id]);
  });

  it("a fact core's record check refuses is 400, and nothing is appended", async () => {
    const env = testWorkspace({ policy: TWIN, store: true });
    const before = env.workspace.plane.events().length;
    const { response } = await env.client.POST("/api/v1/twin/facts", {
      body: { actor: user, fact: { facet: "preferences", key: "My Key", value: "x" } },
    });
    expect(response.status).toBe(400);
    expect(env.workspace.plane.events().length).toBe(before);
  });
});

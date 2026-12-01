// The approval queue (card E8.8) below the browser: on its fixture workspace
// (fixtures/workspaces/approvals/, a routed policy) through the generated
// client in process, the viewer's queue is the one Plane.approvals gives it;
// an approval is one promote event and a refusal one retire event in the
// plane's log; an outsider is shown nothing. And the inspector's credential
// (credential.ts): taken from the address's fragment, which loses it, and
// sent as a bearer credential on every call.
import { describe, expect, it } from "vitest";
import type { Actor } from "../src/api/index.ts";
import { keyFromHash, takeKey, withKey } from "../src/credential.ts";
import { approveRequest, fetchApprovals, refuseRequest } from "../src/data.ts";
import { approvalsWorkspace } from "./workspace.ts";

const ids = (n: number[]) => n.map((k) => `01980000-0000-7000-8000-${String(k).padStart(12, "0")}`);
const [EXPIRED, FIRST, SECOND] = ids([1, 2, 3]) as [string, string, string];

describe("the approval queue's workspace", () => {
  it("holds omar's writes, and the expiry ada's late approval recorded", async () => {
    const { decisions } = await approvalsWorkspace();
    expect(decisions).toEqual([
      `${EXPIRED} allow`,
      `${EXPIRED} deny engram/approval/expired`,
      `${FIRST} allow`,
      `${SECOND} allow`,
    ]);
  });

  it("shows the approver every request, routed, with its expiry and state; an outsider none", async () => {
    const { client, viewer, workload } = await approvalsWorkspace();
    const { requests, policy } = await fetchApprovals(client, viewer);
    expect(policy).toBe("fixture.approvals v1");
    expect(requests.map((r) => [r.item_id, r.state, r.may_decide, r.expires_at])).toEqual([
      [EXPIRED, "expired", false, "2026-11-19T10:00:00.000Z"],
      [FIRST, "pending", true, "2026-11-19T12:30:00.000Z"],
      [SECOND, "pending", true, "2026-11-19T12:40:00.000Z"],
    ]);
    for (const r of requests) expect(r.approvers).toEqual(["role:lead"]);
    const eve = workload.actors.eve as Actor;
    expect((await fetchApprovals(client, eve)).requests).toEqual([]);
  });

  it("an approval is one promote event, a refusal one retire event, each decided by the plane", async () => {
    const { client, viewer, workspace } = await approvalsWorkspace();
    const [, first, second] = (await fetchApprovals(client, viewer)).requests;
    const before = workspace.plane.events().length;
    const approved = await approveRequest(client, viewer, first as never);
    expect(approved.event).toMatchObject({ op: "promote", decision: "allow", item_id: FIRST });
    const refused = await refuseRequest(client, viewer, second as never, "not ours to keep");
    expect(refused.event).toMatchObject({
      op: "retire",
      decision: "allow",
      item_id: SECOND,
      policy_id: "engram/approval/refused",
    });
    expect(
      workspace.plane
        .events()
        .slice(before)
        .map((e) => e.op),
    ).toEqual(["promote", "retire"]);
    const after = (await fetchApprovals(client, viewer)).requests.map((r) => r.state);
    expect(after).toEqual(["expired", "approved", "denied"]);
  });
});

describe("the pin to the version the queue showed (review finding E8.8-1)", () => {
  it("an approval or a refusal of a request whose item was rewritten since is refused as stale", async () => {
    const { client, viewer, workload, workspace } = await approvalsWorkspace();
    const [, first, second] = (await fetchApprovals(client, viewer)).requests;
    const omar = workload.actors.omar as Actor;
    // omar rewrites both after ada listed them: version 2 of each, a new request each.
    for (const itemId of [FIRST, SECOND]) {
      const { data } = await client.POST("/api/v1/items", {
        body: {
          actor: omar,
          item: {
            id: itemId,
            class: "semantic",
            scope: "team:platform",
            owner: omar.id,
            content: `Rewritten ${itemId.slice(-1)}.`,
            provenance: {
              kind: "user",
              ref: "test",
              hash: `sha256:${"0".repeat(64)}`,
              actor: omar.id,
            },
            confidence: 0.9,
            valid_from: "2026-11-01T00:00:00.000Z",
            valid_to: null,
            ttl: null,
            grants: [],
            version: 2,
            lineage: [],
            status: "candidate",
            store_ref: null,
            schema_version: 1,
          },
        },
      });
      expect(data?.item?.version).toBe(2);
    }
    const before = workspace.plane.events().length;
    const approved = await approveRequest(client, viewer, first as never);
    const refused = await refuseRequest(client, viewer, second as never, "not ours to keep");
    for (const r of [approved, refused])
      expect(r.event).toMatchObject({ decision: "deny", policy_id: "engram/approval/stale" });
    expect(
      workspace.plane
        .events()
        .slice(before)
        .map((e) => e.decision),
    ).toEqual(["deny", "deny"]);
  });
});

describe("the inspector's credential", () => {
  it("is taken only from a whole #key= fragment (review finding E8.8-5)", () => {
    expect(keyFromHash("#key=ek_abc")).toBe("ek_abc");
    expect(keyFromHash("#key=ek%5Fabc")).toBe("ek_abc");
    expect(keyFromHash("#key=")).toBeUndefined();
    expect(keyFromHash("#/queue&key=ek_abc")).toBeUndefined();
    expect(keyFromHash("#/queue")).toBeUndefined();
    expect(keyFromHash("")).toBeUndefined();
  });

  it("leaves the address before anything reads it: replaced with #/, the key in memory", () => {
    const replaced: string[] = [];
    const address = (hash: string) => ({
      location: { hash, pathname: "/", search: "" },
      history: {
        replaceState: (_s: unknown, _t: string, url?: string | URL | null) => {
          replaced.push(String(url));
        },
      },
    });
    const holder: { key: string | undefined } = { key: undefined };
    expect(takeKey(holder, address("#/queue"))).toBe(false);
    expect([holder.key, replaced]).toEqual([undefined, []]);
    expect(takeKey(holder, address("#key=ek_abc"))).toBe(true);
    expect([holder.key, replaced]).toEqual(["ek_abc", ["/#/"]]);
    // A malformed key leaves the address too, and changes nothing held.
    expect(takeKey(holder, address("#key=%E0"))).toBe(true);
    expect([holder.key, replaced]).toEqual(["ek_abc", ["/#/", "/#/"]]);
  });

  it("is sent as a bearer credential when held, and nothing is sent without one", async () => {
    const seen: (string | null)[] = [];
    const holder: { key: string | undefined } = { key: undefined };
    const send = withKey(holder, async (r) => {
      seen.push(r.headers.get("authorization"));
      return new Response("{}");
    });
    await send(new Request("http://127.0.0.1:7313/api/v1/viewer"));
    holder.key = "ek_abc";
    await send(new Request("http://127.0.0.1:7313/api/v1/viewer"));
    expect(seen).toEqual([null, "Bearer ek_abc"]);
  });
});

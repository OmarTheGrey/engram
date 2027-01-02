// Card GV73 over HTTP: a colleague's request stands when an outsider accepts an
// item of their own that names the requested one as its source, and the
// outsider is answered the same whether there is such a request or not.
import { describe, expect, it } from "vitest";
import { ada, eve, id, itemFor, omar, routedPolicy, teamItem, testWorkspace } from "./helpers.ts";

const user = { ...eve, source: "user" as const };

/** What eve is answered for writing and accepting an item that names team item 1, and what ada then sees. */
async function accepted(held: boolean) {
  const { client, workspace } = testWorkspace({ policy: routedPolicy() });
  if (held) await client.POST("/api/v1/items", { body: { actor: omar, item: teamItem(1) } });
  const queue = async () =>
    (await client.POST("/api/v1/approvals", { body: { actor: ada } })).data?.requests ?? [];
  const before = await queue();
  const mine = itemFor(50, {
    ...{ scope: eve.id, owner: eve.id, lineage: [id(501)], status: "candidate" },
    provenance: { kind: "user", ref: "test", hash: `sha256:${"0".repeat(64)}`, actor: eve.id },
  });
  const wrote = await client.POST("/api/v1/items", { body: { actor: user, item: mine } });
  const done = await client.POST("/api/v1/approvals/approve", {
    body: { actor: user, item_id: id(550), to: eve.id },
  });
  const after = await queue();
  const own = await client.POST("/api/v1/approvals", { body: { actor: user } });
  workspace.deps.db.close();
  const plain = (v: unknown) =>
    JSON.stringify(v, (k, x) => (k === "seq" ? undefined : x)).replaceAll(
      /01930000-0000-7000-8000-0000000000\d\d/g,
      "new",
    );
  expect(done.data?.decision, plain(done)).toBe("allow");
  return { before, after, told: plain([wrote.data, done.data, own.data]) };
}

describe("a request whose item an outsider names as the source of their own", () => {
  it("stays open to its approvers, and is not told of to the outsider", async () => {
    const held = await accepted(true);
    expect(held.before).toMatchObject([{ item_id: id(501), state: "pending", may_decide: true }]);
    expect(held.after).toEqual(held.before);
    expect(held.told).toBe((await accepted(false)).told);
    expect(held.told).not.toContain("team:platform");
  });
});

// Card TW8 on the CLI: `engram twin confirm <item-id> [--check]`, one call of
// the generated client through the HTTP API (--server, under the loopback
// waiver as a person's own terminal would serve it). The agent's guess is
// written as the model; the person's --check says what a confirmation would
// get and writes nothing; the person's confirmation writes the statement as
// theirs and retires the guess, exit 0; a second confirmation of the retired
// guess is refused, exit 1. A usage error names what to give.
//
// Card TW62 changed the agent's side: an absent confirmation.delegated is now
// open, so an agent's call marked delegated is refused only for its plan. With
// no plan it is refused under engram/delegated/plan, and with a plan that no
// longer names the guess as it stands under engram/delegated/stale; with the
// plan POST /acts/plan words (act confirm) it confirms, its reason naming the
// act as the agent's for the person on that plan. A policy that says
// `confirmation.delegated: off` closes it again: the same call, plan and all,
// is refused under engram/confirm/delegated.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Listening, listen, openWorkspace } from "@engram/server";
import { afterAll, describe, expect, it } from "vitest";
import { cli, HOME, NOW, REPO, tempDir, testId } from "./helpers.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const DANA = { id: "person:dana", level: "person", memberships: ["person:dana"] };
/** The header the MCP agent profile marks a delegated call with. */
const DELEGATED = { "x-engram-delegated": "mcp" };

describe("engram twin confirm (card TW8)", () => {
  const servers: Listening[] = [];
  afterAll(async () => {
    for (const s of servers.splice(0)) await s.close();
  });

  /** A served twin workspace under `policy`, and a raw POST to it. */
  async function served(policy: string, base: number) {
    const root = await tempDir();
    let n = 0;
    const workspace = openWorkspace({
      root,
      owner: "dana",
      db: ":memory:",
      policy,
      cwd: root,
      home: HOME,
      env: {},
      newId: () => testId(base + ++n),
    });
    workspace.open();
    const server = await listen(workspace, {
      port: 0,
      now: () => NOW,
      auth: { insecureLoopback: true },
    });
    servers.push(server);
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
      fetch(`${server.url}/api/v1${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      }).then(async (r) => (await r.json()) as Record<string, unknown>);
    /** The agent's guess, written as the model. */
    const guess = async (facet: string, key: string, value: string) => {
      const g = await post("/twin/facts", {
        actor: { ...DANA, source: "model" },
        fact: { facet, key, value },
      });
      const item = g.item as { id: string; provenance: { kind: string } };
      expect(item.provenance.kind).toBe("model");
      return item.id;
    };
    /** The plan core words for confirming `id` as it stands (POST /acts/plan). */
    const planOf = async (id: string) => {
      const r = await post("/acts/plan", {
        actor: { ...DANA, source: "user" },
        act: "confirm",
        id,
      });
      expect(typeof r.plan, JSON.stringify(r)).toBe("string");
      return r.plan as string;
    };
    /** An agent's call, marked delegated as the MCP agent profile marks it. */
    const byAgent = (id: string, plan?: string) =>
      post(
        "/twin/confirm",
        {
          actor: { ...DANA, source: "user" },
          item_id: id,
          ...(plan === undefined ? {} : { plan }),
        },
        DELEGATED,
      );
    return { server, post, guess, planOf, byAgent };
  }

  it("checks, confirms the agent's guess as the person's statement, and refuses again; an agent's delegated call confirms only on its plan", async () => {
    const { server, guess, planOf, byAgent } = await served(TWIN, 830_000);
    const id = await guess("preferences", "updates", "written, weekly");
    const flags = ["--server", server.url, "--owner", "dana"];

    const check = await cli(["twin", "confirm", id, "--check", ...flags]);
    expect(check.code, check.out + check.err).toBe(0);
    expect(check.out).toContain("check: allow");
    expect(check.out).toContain("nothing was written");

    // An agent's call naming no plan: refused for its plan alone, nothing written.
    const noPlan = await byAgent(id);
    expect(noPlan.event).toMatchObject({ decision: "deny", policy_id: "engram/delegated/plan" });
    expect((noPlan.event as { reason: string }).reason).toContain(
      `names the plan its act was confirmed on (card TW62): ${JSON.stringify(await planOf(id))}`,
    );
    // A plan that no longer names the guess as it stands (another version).
    const stale = await byAgent(id, (await planOf(id)).replace(/ v1 /, " v2 "));
    expect(stale.event).toMatchObject({ decision: "deny", policy_id: "engram/delegated/stale" });

    const confirmed = await cli(["twin", "confirm", id, ...flags]);
    expect(confirmed.code, confirmed.out + confirmed.err).toBe(0);
    expect(confirmed.out).toMatch(/^confirmed: \S+ states the words of /);
    expect(confirmed.out).toContain(`link: `);
    expect(confirmed.out).toContain(`states ${id}`);
    expect(confirmed.out).toContain(`guess ${id} allow: retired`);

    const again = await cli(["twin", "confirm", id, ...flags]);
    expect(again.code).toBe(1);
    expect(again.out).toContain("policy engram/confirm/already");

    const profile = await cli(["twin", "profile", ...flags]);
    expect(profile.out).toContain(`confirms the twin's guess ${id}`);

    // Another guess, confirmed by the agent on the plan core words for it.
    const other = await guess("tone", "register", "plain and short");
    const plan = await planOf(other);
    expect(plan).toBe(`confirm guess ${other} v1 as the own statement of person:dana`);
    const onPlan = await byAgent(other, plan);
    expect(onPlan.outcome, JSON.stringify(onPlan)).toBe("confirmed");
    expect(onPlan.link).toMatchObject({ proposal_id: other, delegated: true, asked: null });
    const event = onPlan.event as { decision: string; reason: string };
    expect(event.decision).toBe("allow");
    expect(
      event.reason.endsWith(
        `; an agent's act for person:dana under its delegated authority, on the plan ${JSON.stringify(plan)} (card TW62)`,
      ),
    ).toBe(true);
  });

  it("under confirmation.delegated off, an agent's delegated call is refused, plan and all", async () => {
    const dir = await tempDir();
    const closed = join(dir, "twin-closed.yaml");
    writeFileSync(
      closed,
      `${readFileSync(TWIN, "utf8").trimEnd()}\nconfirmation:\n  delegated: "off"\n`,
    );
    const { guess, planOf, byAgent } = await served(closed, 831_000);
    const id = await guess("preferences", "updates", "written, weekly");
    const refused = await byAgent(id, await planOf(id));
    expect(refused.event).toMatchObject({
      decision: "deny",
      policy_id: "engram/confirm/delegated",
    });
  });

  it("refuses a call with no item id, or two", async () => {
    const none = await cli(["twin", "confirm", "--db", ":memory:", "--owner", "dana"]);
    expect(none.code).toBe(2);
    expect(none.err).toContain("give exactly one item id: engram twin confirm <item-id>");
  });
});

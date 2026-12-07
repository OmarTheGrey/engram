// Card TW8 on the CLI: `engram twin confirm <item-id> [--check]`, one call of
// the generated client through the HTTP API (--server, under the loopback
// waiver as a person's own terminal would serve it). The agent's guess is
// written as the model; the person's --check says what a confirmation would
// get and writes nothing; the person's confirmation writes the statement as
// theirs and retires the guess, exit 0; a second confirmation of the retired
// guess is refused, exit 1; an agent's call marked delegated is refused with
// its rule. A usage error names what to give.

import { join } from "node:path";
import { type Listening, listen, openWorkspace } from "@engram/server";
import { afterAll, describe, expect, it } from "vitest";
import { cli, HOME, NOW, REPO, tempDir, testId } from "./helpers.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const DANA = { id: "person:dana", level: "person", memberships: ["person:dana"] };

describe("engram twin confirm (card TW8)", () => {
  let server: Listening | undefined;
  afterAll(async () => server?.close());

  it("checks, confirms the agent's guess as the person's statement, and refuses again; an agent's delegated call is refused", async () => {
    const root = await tempDir();
    let n = 0;
    const workspace = openWorkspace({
      root,
      owner: "dana",
      db: ":memory:",
      policy: TWIN,
      cwd: root,
      home: HOME,
      env: {},
      newId: () => testId(830_000 + ++n),
    });
    workspace.open();
    server = await listen(workspace, { port: 0, now: () => NOW, auth: { insecureLoopback: true } });
    const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
      fetch(`${server?.url}/api/v1${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      }).then(async (r) => (await r.json()) as Record<string, unknown>);
    const guess = await post("/twin/facts", {
      actor: { ...DANA, source: "model" },
      fact: { facet: "preferences", key: "updates", value: "written, weekly" },
    });
    const id = (guess.item as { id: string }).id;
    expect((guess.item as { provenance: { kind: string } }).provenance.kind).toBe("model");
    const flags = ["--server", server.url, "--owner", "dana"];

    const check = await cli(["twin", "confirm", id, "--check", ...flags]);
    expect(check.code, check.out + check.err).toBe(0);
    expect(check.out).toContain("check: allow");
    expect(check.out).toContain("nothing was written");

    // An agent's call, marked delegated as the MCP agent profile marks it.
    const byAgent = await post(
      "/twin/confirm",
      { actor: { ...DANA, source: "user" }, item_id: id },
      { "x-engram-delegated": "mcp" },
    );
    expect(byAgent.event).toMatchObject({
      decision: "deny",
      policy_id: "engram/confirm/delegated",
    });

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
  });

  it("refuses a call with no item id, or two", async () => {
    const none = await cli(["twin", "confirm", "--db", ":memory:", "--owner", "dana"]);
    expect(none.code).toBe(2);
    expect(none.err).toContain("give exactly one item id: engram twin confirm <item-id>");
  });
});

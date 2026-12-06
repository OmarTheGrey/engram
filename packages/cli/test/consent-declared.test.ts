// Card TW40 on the CLI: `engram consent declare | list | withdraw`, each one
// call of the generated client, in process and through the HTTP API. A
// declared topic refuses the person's own covered write with the gate's rule
// and a reason naming the declared opt-out by id; the list shows it with its
// topic's words (the person's own terminal) and the policy's own; --for is
// Incognito, sent as a length the plane makes a window of from its own
// clock; withdraw ends it. An agent's declaration of every write is a notice
// at the top of the list until the person marks it seen (card TW40's review,
// F6), and the list says a topic matches whole words only (F7). Usage errors
// name what to give.
import { join } from "node:path";
import { type Listening, listen, openWorkspace } from "@engram/server";
import { afterAll, describe, expect, it } from "vitest";
import { cli, HOME, NOW, REPO, tempDir, testId } from "./helpers.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const POLICY = join(REPO, "fixtures/workloads/e9-12-consent-twin.yaml");

const idOf = (out: string) => /opt-out (\S+) of person:dana/.exec(out)?.[1] as string;

describe("engram consent (card TW40)", () => {
  it("declares a topic, refuses a covered write naming the declared opt-out, lists it, and withdraws it", async () => {
    const root = await tempDir();
    const db = join(await tempDir(), "engram.db");
    const flags = ["--root", root, "--owner", "dana", "--db", db, "--policy", TWIN];

    const declared = await cli(["consent", "declare", ...flags, "--topic", "salary"]);
    expect(declared.code, declared.out + declared.err).toBe(0);
    expect(declared.out).toContain("allow: declared opt-out");
    expect(declared.out).toContain("policy engram/consent/declare");
    const id = idOf(declared.out);
    expect(declared.out).toContain(`opt-out ${id} of person:dana: topic "salary"`);

    const written = await cli([
      "write",
      ...flags,
      "--content",
      "My salary review is in March, ref 7731.",
    ]);
    expect(written.code).toBe(1);
    expect(written.out).toContain(`deny: declared opt-out ${id} of person:dana (a topic)`);
    expect(written.out).toContain("policy engram/write/consent");
    expect(written.out).not.toContain("7731");

    const listed = await cli(["consent", ...flags]);
    expect(listed.code).toBe(0);
    expect(listed.out).toContain("person:dana: 1 declared opt-out, 0 opt-outs of policy");
    expect(listed.out).toContain(`${id}  topic "salary"; in force; declared by you, unverified`);
    expect(listed.out).toContain("a topic matches whole words only");

    const withdrawn = await cli(["consent", "withdraw", id, ...flags]);
    expect(withdrawn.code, withdrawn.out).toBe(0);
    expect(withdrawn.out).toContain("policy engram/consent/withdraw");
    const again = await cli(["write", ...flags, "--content", "My salary review is in March."]);
    expect(again.code, again.out).toBe(0);
  });

  it("--for is Incognito from now, and the list names the policy's own opt-outs beside", async () => {
    const root = await tempDir();
    const db = join(await tempDir(), "engram.db");
    const flags = ["--root", root, "--owner", "dana", "--db", db, "--policy", POLICY];
    const d = await cli(["consent", "declare", ...flags, "--for", "2h", "--json"]);
    expect(d.code, d.out + d.err).toBe(0);
    const change = JSON.parse(d.out) as { opt_out: { since: string; until: string } };
    expect(Date.parse(change.opt_out.until) - Date.parse(change.opt_out.since)).toBe(7_200_000);
    const w = await cli(["write", ...flags, "--content", "Lunch on Monday."]);
    expect(w.code).toBe(1);
    expect(w.out).toContain("window [");
    const listed = await cli(["consent", "list", ...flags]);
    expect(listed.out).toContain("1 declared opt-out, 3 opt-outs of policy fixture.twin-consent");
    expect(listed.out).toContain('policy consent.opt_outs[0]  topic "health"');
  });

  it("refuses a declaration with nothing to hold back, --all with a field, and a withdrawal with no id", async () => {
    const flags = ["--owner", "dana", "--db", join(await tempDir(), "engram.db")];
    const none = await cli(["consent", "declare", ...flags]);
    expect(none.code).toBe(2);
    expect(none.err).toContain("give what not to record");
    const both = await cli(["consent", "declare", ...flags, "--all", "--topic", "x"]);
    expect(both.code).toBe(2);
    const noId = await cli(["consent", "withdraw", ...flags]);
    expect(noId.code).toBe(2);
    expect(noId.err).toContain("give exactly one opt-out id");
    const noSeen = await cli(["consent", "seen", ...flags]);
    expect(noSeen.code).toBe(2);
    expect(noSeen.err).toContain("engram consent seen <id>");
    const badFor = await cli(["consent", "declare", ...flags, "--for", "soon"]);
    expect(badFor.code).toBe(2);
    expect(badFor.err).toContain("is not a length such as 30m");
  });

  let server: Listening | undefined;
  afterAll(async () => server?.close());

  it("declares and lists through the HTTP API with --server", async () => {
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
      newId: () => testId(820_000 + ++n),
    });
    workspace.open();
    server = await listen(workspace, { port: 0, now: () => NOW, auth: { insecureLoopback: true } });
    const flags = ["--server", server.url, "--owner", "dana"];
    const d = await cli(["consent", "declare", ...flags, "--topic", "salary"]);
    expect(d.code, d.out + d.err).toBe(0);
    const l = await cli(["consent", ...flags]);
    expect(l.out).toContain('topic "salary"; in force');

    // An agent declares every write for an hour (the delegated mark, as the
    // MCP agent profile sends it): a notice heads the person's list until
    // the person marks it seen.
    const byAgent = await fetch(`${server.url}/api/v1/consent/declare`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-engram-delegated": "mcp" },
      body: JSON.stringify({
        actor: { id: "person:dana", level: "person", memberships: ["person:dana"], source: "user" },
        opt_out: { scope: "person:dana" },
        for_seconds: 3600,
      }),
    });
    const agentChange = (await byAgent.json()) as { opt_out: { id: string; agent: boolean } };
    expect(agentChange.opt_out.agent).toBe(true);
    const noticed = await cli(["consent", ...flags]);
    expect(noticed.out.split(/\r?\n/)[0]).toMatch(
      /^notice: Your agent declared an opt-out of every write/,
    );
    expect(noticed.out).toContain(`${agentChange.opt_out.id}  every write, window [`);
    expect(noticed.out).toContain("declared by your agent");
    // The person's own profile starts with the same notice.
    const profile = await cli(["twin", "profile", ...flags]);
    expect(profile.code, profile.err).toBe(0);
    expect(profile.out.split(/\r?\n/)[0]).toMatch(/^notice: Your agent declared an opt-out/);
    const seen = await cli(["consent", "seen", agentChange.opt_out.id, ...flags]);
    expect(seen.code, seen.out + seen.err).toBe(0);
    expect(seen.out).toContain("policy engram/consent/seen");
    expect((await cli(["consent", ...flags])).out).not.toContain("notice:");
    expect((await cli(["twin", "profile", ...flags])).out).not.toContain("notice:");
  });
});

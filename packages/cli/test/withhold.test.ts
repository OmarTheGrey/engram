// Card TW11 on the CLI: `engram withhold [list] | set | release`, `engram
// pause` and `engram resume`, each one call of the generated client, in
// process and through the HTTP API. Dana withholds an item she granted Sam:
// Sam's read by id returns nothing, as for an id never shared with him;
// Dana's own read returns it; the list shows it; release ends it. A pause
// keeps every item of her scope from Sam until she resumes. Usage errors
// name what to give.
import { join } from "node:path";
import { type Listening, listen, openWorkspace } from "@engram/server";
import { afterAll, describe, expect, it } from "vitest";
import { cli, HOME, NOW, REPO, tempDir, testId } from "./helpers.ts";

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const EXPIRES = "2027-06-01T00:00:00Z";

const withholdId = (out: string) => /withhold (\S+) of person:dana/.exec(out)?.[1] as string;

describe("engram withhold, pause and resume (card TW11)", () => {
  it("withholds an item Sam was granted, answers Sam as for an unknown id, lists it, and releases it", async () => {
    const root = await tempDir();
    const db = join(await tempDir(), "engram.db");
    const flags = ["--root", root, "--owner", "dana", "--db", db, "--policy", TWIN];
    const asSam = [...flags, "--as", "person:sam"];
    const id = testId(7001);
    const w = await cli(["write", ...flags, "--id", id, "--content", "Dana's travel plan."]);
    expect(w.code, w.out + w.err).toBe(0);
    const g = await cli([
      ...["grants", id, ...flags],
      ...["--add", `person:sam,class=semantic,expires=${EXPIRES}`],
    ]);
    expect(g.code, g.out + g.err).toBe(0);
    expect((await cli(["read", "--item", id, ...asSam])).out).toContain("Dana's travel plan.");

    const held = await cli(["withhold", "--item", id, ...flags, "--for", "2h"]);
    expect(held.code, held.out + held.err).toBe(0);
    expect(held.out).toContain("policy engram/withhold/set");
    const row = withholdId(held.out);
    expect(held.out).toContain(`withhold ${row} of person:dana: item ${id}, level private, until`);

    const samRead = await cli(["read", "--item", id, ...asSam]);
    const samNone = await cli(["read", "--item", testId(7999), ...asSam]);
    expect(samRead.out).not.toContain("Dana's travel plan.");
    // The same answer but the read event's own id.
    const neutral = (out: string, asked: string) =>
      out.replaceAll(asked, "<id>").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<event>");
    expect(neutral(samRead.out, id)).toBe(neutral(samNone.out, testId(7999)));
    expect((await cli(["read", "--item", id, ...flags])).out).toContain("Dana's travel plan.");

    const listed = await cli(["withhold", ...flags]);
    expect(listed.code).toBe(0);
    expect(listed.out).toContain("person:dana: 1 withhold; your twin is not paused");
    expect(listed.out).toContain(`${row}  item ${id}, level private, until`);
    expect(listed.out).toContain("; in force; set by person:dana at");

    const released = await cli(["withhold", "release", row, ...flags]);
    expect(released.code, released.out).toBe(0);
    expect(released.out).toContain("policy engram/withhold/release");
    expect((await cli(["read", "--item", id, ...asSam])).out).toContain("Dana's travel plan.");
  });

  it("pauses every item of the scope from Sam until resumed", async () => {
    const root = await tempDir();
    const db = join(await tempDir(), "engram.db");
    const flags = ["--root", root, "--owner", "dana", "--db", db, "--policy", TWIN];
    const asSam = [...flags, "--as", "person:sam"];
    const id = testId(7002);
    await cli(["write", ...flags, "--id", id, "--content", "Dana's other note."]);
    await cli([
      ...["grants", id, ...flags],
      ...["--add", `person:sam,class=semantic,expires=${EXPIRES}`],
    ]);
    const paused = await cli(["pause", ...flags]);
    expect(paused.code, paused.out + paused.err).toBe(0);
    expect(paused.out).toContain("policy engram/withhold/pause");
    expect((await cli(["read", ...asSam])).out).not.toContain("Dana's other note.");
    expect((await cli(["withhold", "list", ...flags])).out).toContain("your twin is paused");
    const again = await cli(["pause", ...flags]);
    expect(again.code).toBe(1);
    expect(again.out).toContain("policy engram/withhold/duplicate");
    const resumed = await cli(["resume", ...flags]);
    expect(resumed.code, resumed.out).toBe(0);
    expect(resumed.out).toContain("policy engram/withhold/resume");
    expect((await cli(["read", ...asSam])).out).toContain("Dana's other note.");
    const twice = await cli(["resume", ...flags]);
    expect(twice.code).toBe(1);
    expect(twice.out).toContain("policy engram/withhold/not-paused");
  });

  it("refuses a withhold with no target or two, a subcommand's stray flags, and a release with no id", async () => {
    const flags = ["--owner", "dana", "--db", join(await tempDir(), "engram.db")];
    const none = await cli(["withhold", "set", ...flags]);
    expect(none.code).toBe(2);
    expect(none.err).toContain("give what to keep back");
    const both = await cli(["withhold", ...flags, "--item", testId(1), "--facet", "expertise"]);
    expect(both.code).toBe(2);
    const stray = await cli(["withhold", "release", testId(1), ...flags, "--for", "1h"]);
    expect(stray.code).toBe(2);
    expect(stray.err).toContain("--for is set's");
    const noId = await cli(["withhold", "release", ...flags]);
    expect(noId.code).toBe(2);
    expect(noId.err).toContain("give exactly one withhold id");
    const badFor = await cli(["pause", ...flags, "--for", "soon"]);
    expect(badFor.code).toBe(2);
    expect(badFor.err).toContain("is not a length such as 30m");
    // A call the plane refuses as invalid is named in the terminal's words,
    // not by the plane's internal method (TW11's review, F5).
    const past = await cli([
      "withhold",
      ...flags,
      "--facet",
      "expertise",
      "--until",
      "2020-01-01T00:00:00Z",
    ]);
    expect(past.code).not.toBe(0);
    expect(past.err).toContain("engram withhold: the end 2020-01-01T00:00:00Z is not after now");
    expect(past.err).not.toContain("Plane.");
    const open = await cli([
      "withhold",
      ...flags,
      "--facet",
      "expertise",
      "--sensitivity",
      "public",
    ]);
    expect(open.err).toMatch(/^engram withhold: level public names what nothing holds back/m);
    expect(open.err).not.toContain("Plane.");
  });

  let server: Listening | undefined;
  afterAll(async () => server?.close());

  it("withholds, lists and releases through the HTTP API with --server; an agent's release is refused", async () => {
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
    const flags = ["--server", server.url, "--owner", "dana"];
    const held = await cli(["withhold", "set", ...flags, "--facet", "expertise", "--json"]);
    expect(held.code, held.out + held.err).toBe(0);
    const change = JSON.parse(held.out) as { withhold: { id: string; facet: string } };
    expect(change.withhold.facet).toBe("expertise");
    expect((await cli(["withhold", ...flags])).out).toContain("facet expertise: each of its items");
    // The MCP agent profile's content actor (source model) lifts nothing.
    const byAgent = await fetch(`${server.url}/api/v1/withhold/release`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        actor: {
          id: "person:dana",
          level: "person",
          memberships: ["person:dana"],
          source: "model",
        },
        id: change.withhold.id,
      }),
    });
    expect(((await byAgent.json()) as { event: { policy_id: string } }).event.policy_id).toBe(
      "engram/withhold/owner",
    );
    const released = await cli(["withhold", "release", change.withhold.id, ...flags]);
    expect(released.code, released.out + released.err).toBe(0);
  });
});

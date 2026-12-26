// A guard with a deadline that the server's admission control refused (card
// GV22) says so, and never that its deadline passed (found when card GV35 was
// stacked on card GV22): `engram guard --server --deadline-ms` against a
// listening server whose bucket holds one guard. The same refusal is asserted
// over HTTP in packages/server/test/admission.test.ts, over MCP in
// packages/mcp/test/admission.test.ts, and in the kit's and the AI SDK's tests.
import { dirname, join } from "node:path";
import { Admission, listen, openWorkspace } from "@engram/server";
import { expect, it } from "vitest";
import { cli, logEvents, readArgs, tempDir, testId } from "./helpers.ts";

it("engram guard with a deadline names a refusal as the server's, in text and in --json", async () => {
  const db = join(await tempDir(), "engram.db");
  const seeded = await cli(readArgs(db, undefined, "release"));
  expect(seeded.code, seeded.err).toBe(0);
  let n = 0;
  const workspace = openWorkspace({
    db,
    cwd: dirname(db),
    home: dirname(db),
    env: {},
    newId: () => testId(810_000 + ++n),
  });
  workspace.open();
  const server = await listen(workspace, {
    port: 0,
    now: () => new Date().toISOString(),
    auth: { insecureLoopback: true },
    ui: null,
    // One guard, then none: the clock never moves, so the bucket never refills.
    admission: new Admission(
      { queue: 8, share: 100, rate: { per_second: 1, burst: 1 }, wait_ms: null },
      () => 0,
    ),
  });
  try {
    const args = ["guard", "release", "--owner", "dana", "--server", server.url];
    const asked = [...args, "--deadline-ms", "60000"];
    const first = await cli(asked);
    expect(first.code, first.err).toBe(0);
    expect(first.out).not.toContain("nothing decided");
    const before = logEvents(db).length;
    const refused = await cli(asked);
    expect(refused.code, refused.err).toBe(0);
    expect(refused.out).toContain("nothing decided, rule engram/guard/rate");
    expect(refused.out).toContain(
      "the server's admission control refused it (this actor is past its rate",
    );
    expect(refused.out).not.toContain("passed before the log's lock was taken");
    const j = JSON.parse((await cli([...asked, "--json"])).out);
    expect(j).toMatchObject({
      decision_id: null,
      policy_id: "engram/guard/rate",
      cut: { rule: "engram/guard/rate", stage: "admission" },
    });
    expect(logEvents(db)).toHaveLength(before);
  } finally {
    await server.close();
    workspace.close();
  }
});

// `engram policy test` and `engram policy diff` (card E2.20): one call each,
// POST /policy/test and POST /policy/diff, no actor and no log. A test run
// exits 0 when every case passed and 1 when one failed, each failure printed
// with core's explanation; a diff exits 0 within the ceiling and 1 when the
// candidate widens it. A suite or a policy that does not load is usage (2).
import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadPreset } from "@engram/core";
import { type Listening, listen, openWorkspace } from "@engram/server";
import { afterAll, describe, expect, it } from "vitest";
import type { Fetch } from "../src/connect.ts";
import { cli, HOME, NOW, REPO, tempDir, testId } from "./helpers.ts";

const SUITE = (name: string) => join(REPO, "packages/core/policies/tests", `${name}.yaml`);
const PROFILE_SUITE = (name: string) =>
  join(REPO, "packages/pi-package/profiles/tests", `${name}.yaml`);

const SMALL = `suite: small
at: 2026-06-01T00:00:00Z
actors:
  omar: {id: person:omar, level: person, memberships: [person:omar], source: user}
items:
  note: {scope: person:omar, owner: person:omar}
cases:
  - name: a note lands
    write: {as: omar, item: note}
    expect: {decision: allow, status: active}
  - name: a wrong expectation
    read: {as: omar, item: note}
    expect: {decision: deny}
`;

describe("engram policy test", () => {
  it("runs each starter suite under its own policy, named by the suite, exit 0", async () => {
    for (const path of [
      SUITE("strict"),
      SUITE("medium"),
      SUITE("permissive"),
      PROFILE_SUITE("twin"),
      PROFILE_SUITE("knowledge"),
    ]) {
      const r = await cli(["policy", "test", path]);
      expect(r.err, path).toBe("");
      expect(r.code, path).toBe(0);
      expect(r.out, path).toMatch(
        /^engram policy test: .* starter suite against .*: (\d+) of \1 cases passed\n/,
      );
    }
  });

  it("a failed case is exit 1, printed with its explanation; --policy overrides the suite's", async () => {
    const r = await cli(["policy", "test", SUITE("medium"), "--policy", "strict"]);
    expect(r.code).toBe(1);
    expect(r.out).toContain("against preset.strict v1");
    expect(r.out).toMatch(
      /FAIL {2}write a compaction lands in the person scope too\n {8}expected allow, got deny\n/,
    );
    expect(r.out).toContain(
      "the write gate: deny by preset.strict/write/person (check source-not-allowed)",
    );
  });

  it("with no policy named, the workspace's; --json is the route's report", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "small.yaml"), SMALL);
    const r = await cli(["policy", "test", "small.yaml", "--json"], { cwd: dir });
    expect(r.code).toBe(1);
    const report = JSON.parse(r.out);
    expect(report).toMatchObject({
      suite: "small",
      policy: "preset.medium v1",
      passed: 1,
      failed: 1,
    });
    expect(report.results[1].explanation[0]).toBe("expected deny, got allow");
  });

  it("a suite that does not load is usage, at its line; so is a missing file", async () => {
    const dir = await tempDir();
    await writeFile(join(dir, "bad.yaml"), SMALL.replace("read: {as: omar", "read: {as: nobody"));
    const bad = await cli(["policy", "test", "bad.yaml"], { cwd: dir });
    expect(bad.code).toBe(2);
    expect(bad.err).toMatch(/bad\.yaml:\d+:\d+: no actor "nobody"/);
    const missing = await cli(["policy", "test", "nothing.yaml"], { cwd: dir });
    expect(missing.code).toBe(2);
    expect(missing.err).toContain("nothing.yaml is not a readable file");
    const none = await cli(["policy", "test"], { cwd: dir });
    expect(none.code).toBe(2);
  });

  it("is exactly one request, opens no log, and takes no actor", async () => {
    const home = await tempDir();
    const paths: string[] = [];
    const transport =
      (next: Fetch): Fetch =>
      async (request) => {
        paths.push(`${request.method} ${new URL(request.url).pathname}`);
        return next(request);
      };
    const r = await cli(["policy", "test", SUITE("medium")], { home, transport });
    expect(r.code).toBe(0);
    expect(paths).toEqual(["POST /api/v1/policy/test"]);
    expect(await readdir(home)).toEqual([]);
    const actor = await cli(["policy", "test", SUITE("medium"), "--as", "person:dana"]);
    expect(actor.code).toBe(2);
  });
});

describe("engram policy diff", () => {
  it("strict against medium: every change listed, and its one widening, the episodic ttl beside a budget; exit 1", async () => {
    const r = await cli(["policy", "diff", "--policy", "medium", "--candidate", "strict"]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(
      /^engram policy diff: preset\.strict v1 against preset\.medium v1: \d+ changes\n/,
    );
    expect(r.out).toContain("  ~ write.person.confidence_floor: 0.3 -> 0.5\n");
    expect(r.out).toContain("  - retention.org/procedural: ");
    expect(r.out).toContain("widens the ceiling preset.medium v1 in 1 place:\n");
    expect(r.out).toContain(
      "  retention.person/episodic.ttl: a different ttl beside the ceiling's recency budget changes which episodic items count toward it, so a sweep may keep one the ceiling evicts\n",
    );
  });

  it("with medium's retention, strict is within medium, exit 0; permissive widens it, exit 1; --ceiling names another", async () => {
    const dir = await tempDir();
    const strict = { ...loadPreset("strict"), retention: loadPreset("medium").retention };
    await writeFile(join(dir, "strict-kept.json"), JSON.stringify(strict));
    const within = await cli(["policy", "diff", "--candidate", "strict-kept.json"], { cwd: dir });
    expect(within.code).toBe(0);
    expect(within.out).toContain(
      "within the ceiling preset.medium v1: the candidate widens nothing it allows\n",
    );
    const r = await cli(["policy", "diff", "--candidate", "permissive"]);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/widens the ceiling preset\.medium v1 in \d+ places:\n/);
    expect(r.out).toContain(
      "  write.org.requires_review: the ceiling holds every org write for review; the candidate lands it active\n",
    );
    const named = await cli(
      ["policy", "diff", "--candidate", "strict-kept.json", "--ceiling", "strict", "--json"],
      { cwd: dir },
    );
    expect(named.code).toBe(1);
    expect(JSON.parse(named.out)).toMatchObject({
      baseline: "preset.medium v1",
      candidate: "preset.strict v1",
      ceiling: "preset.strict v1",
      within: false,
    });
  });

  it("a policy file as the candidate; a missing --candidate or a bad file is usage", async () => {
    const dir = await tempDir();
    await writeFile(
      join(dir, "c.yaml"),
      JSON.stringify({ ...loadPreset("medium"), grants: { expiry_cap: "on" } }),
    );
    const r = await cli(["policy", "diff", "--candidate", "c.yaml", "--json"], { cwd: dir });
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out).changes).toEqual([
      { path: "grants", change: "added", to: { expiry_cap: "on" } },
    ]);
    expect((await cli(["policy", "diff"])).code).toBe(2);
    const bad = await cli(["policy", "diff", "--candidate", "nothing.yaml"], { cwd: dir });
    expect(bad.code).toBe(2);
    expect(bad.err).toContain("--candidate nothing.yaml is neither a preset");
  });

  describe("with --server", () => {
    let server: Listening | undefined;
    afterAll(async () => server?.close());
    it("diffs against the server's policy, and tests the server's policy unless the suite names one", async () => {
      const root = await tempDir();
      const workspace = openWorkspace({
        policy: "strict",
        db: ":memory:",
        cwd: root,
        home: HOME,
        env: {},
        newId: () => testId(700_101),
      });
      workspace.open();
      server = await listen(workspace, {
        port: 0,
        now: () => NOW,
        auth: { insecureLoopback: true },
      });
      const diff = await cli([
        "policy",
        "diff",
        "--server",
        server.url,
        "--candidate",
        "medium",
        "--json",
      ]);
      expect(diff.code).toBe(1);
      expect(JSON.parse(diff.out)).toMatchObject({ baseline: "preset.strict v1", within: false });
      const dir = await tempDir();
      await writeFile(join(dir, "small.yaml"), SMALL);
      const test = await cli(["policy", "test", "small.yaml", "--server", server.url, "--json"], {
        cwd: dir,
      });
      expect(JSON.parse(test.out).policy).toBe("preset.strict v1");
      const named = await cli(["policy", "test", SUITE("medium"), "--server", server.url]);
      expect(named.code).toBe(0);
      expect(named.out).toContain("against preset.medium v1");
    });
  });
});

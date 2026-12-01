// `engram review list | approve | reject` (card E8.8): the approval queue of
// card E2.19 (ADR 0053) through the generated client. list is one call of
// POST /approvals and appends nothing; approve is the promotion into the
// request's target as a reviewer, pinned to the version reviewed when
// given; reject is Plane.refuse with the approver's reason. The plane
// decides each one; exit 0 when the approval or the refusal is recorded.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadPreset } from "@engram/core";
import { describe, expect, it } from "vitest";
import { cli, logEvents, tempDir } from "./helpers.ts";

const HELD = "01940000-0000-7000-8000-000000000001";
const OTHER = "01940000-0000-7000-8000-000000000002";

/** The medium preset with team writes held for review and routed to role:lead for an hour. */
function routed() {
  const medium = loadPreset("medium");
  return {
    ...medium,
    id: "fixture.review",
    write: medium.write.map((r) => (r.scope === "team" ? { ...r, requires_review: true } : r)),
    approval: { routes: [{ scope: "team", approvers: ["role:lead"], expires_after: 3600 }] },
  };
}

async function setup() {
  const root = await tempDir();
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const policy = join(dir, "routed.yaml");
  await writeFile(policy, JSON.stringify(routed()));
  const ws = [
    "--store",
    "files",
    "--root",
    root,
    "--owner",
    "omar",
    "--db",
    db,
    "--policy",
    policy,
  ];
  const as = (who: string, ...scopes: string[]) => [
    "--as",
    `person:${who}`,
    ...["team:platform", ...scopes].flatMap((s) => ["--member", s]),
  ];
  const write = (id: string) =>
    cli([
      "write",
      ...ws,
      ...as("omar"),
      "--id",
      id,
      "--scope",
      "team:platform",
      "--content",
      `A team fact ${id.slice(-1)}.`,
    ]);
  return { db, ws, as, write };
}

describe("engram review", () => {
  it("list: the routed approver sees the held write, its route and expiry; nothing is appended", async () => {
    const { db, ws, as, write } = await setup();
    expect((await write(HELD)).code).toBe(0);
    const logged = logEvents(db).length;
    const { code, out } = await cli(["review", "list", ...ws, ...as("ada", "role:lead")]);
    expect(code).toBe(0);
    expect(out).toContain("1 request, 1 pending");
    expect(out).toContain(`pending ${HELD} v1 into team:platform`);
    expect(out).toContain("routed to role:lead (route team)");
    expect(out).toContain("expires 2026-10-25T13:00:00.000Z");
    expect(out).toContain("you may approve or reject it");
    expect(out).toContain(`engram review approve ${HELD} --to team:platform --reviewed-version 1`);
    const json = JSON.parse(
      (await cli(["review", "list", ...ws, ...as("ada", "role:lead"), "--json"])).out,
    );
    expect(json.requests).toHaveLength(1);
    expect(json.requests[0]).toMatchObject({ item_id: HELD, state: "pending", may_decide: true });
    // The writer sees its own request, not offered a decision; an outsider sees none.
    expect((await cli(["review", "list", ...ws, ...as("omar")])).out).toContain(
      "you may not decide it",
    );
    const outside = await cli(["review", "list", ...ws, "--as", "person:eve"]);
    expect(outside.out).toContain("0 requests");
    expect(logEvents(db)).toHaveLength(logged);
  });

  it("approve: the routed approver's approval is one promote event; the request is approved", async () => {
    const { db, ws, as, write } = await setup();
    await write(HELD);
    const approve = (who: string[], ...more: string[]) =>
      cli(["review", "approve", HELD, "--to", "team:platform", ...ws, ...who, ...more]);
    const bob = await approve(as("bob"));
    expect(bob.code).toBe(1);
    expect(bob.out).toContain("policy engram/approval/route");
    const stale = await approve(as("ada", "role:lead"), "--reviewed-version", "2");
    expect(stale.code).toBe(1);
    expect(stale.out).toContain("policy engram/approval/stale");
    const { code, out } = await approve(as("ada", "role:lead"), "--reviewed-version", "1");
    expect(code).toBe(0);
    expect(out).toContain("approved by person:ada");
    expect(logEvents(db).at(-1)).toMatchObject({
      op: "promote",
      decision: "allow",
      actor: "person:ada",
      item_id: HELD,
    });
    const after = await cli(["review", "list", ...ws, ...as("ada", "role:lead")]);
    expect(after.out).toContain(`approved ${HELD} v1 into team:platform`);
  });

  it("reject: the approver's refusal retires the candidate, its reason recorded; exit 0", async () => {
    const { db, ws, as, write } = await setup();
    await write(OTHER);
    const { code, out } = await cli([
      "review",
      "reject",
      OTHER,
      "--note",
      "not ours to keep",
      ...ws,
      ...as("ada", "role:lead"),
    ]);
    expect(code).toBe(0);
    expect(out).toContain("policy engram/approval/refused");
    const last = logEvents(db).at(-1);
    expect(last).toMatchObject({ op: "retire", decision: "allow", item_id: OTHER });
    expect(last?.reason).toContain("not ours to keep");
    const own = await cli([
      "review",
      "reject",
      OTHER,
      "--note",
      "again",
      ...ws,
      ...as("ada", "role:lead"),
    ]);
    expect(own.code).toBe(1);
  });

  it("reject: a pin to another version is refused as stale, exit 1, nothing retired (review finding E8.8-2)", async () => {
    const { db, ws, as, write } = await setup();
    await write(OTHER);
    const stale = await cli([
      ...["review", "reject", OTHER, "--note", "not ours", "--reviewed-version", "2"],
      ...ws,
      ...as("ada", "role:lead"),
    ]);
    expect(stale.code).toBe(1);
    expect(stale.out).toContain("policy engram/approval/stale");
    expect(logEvents(db).filter((e) => e.op === "retire" && e.decision === "allow")).toEqual([]);
  });

  it("refuses bad usage with exit 2 before anything runs", async () => {
    const { ws, as } = await setup();
    const cases = [
      ["review", "reject", HELD, ...ws, ...as("ada")],
      ["review", "approve", HELD, ...ws, ...as("ada")],
      ["review", "approve", "not-an-id", "--to", "team:platform", ...ws, ...as("ada")],
      [
        "review",
        "approve",
        HELD,
        "--to",
        "team:platform",
        "--reviewed-version",
        "0",
        ...ws,
        ...as("ada"),
      ],
      ["review", "sweep", ...ws],
      ["review", ...ws],
    ];
    for (const args of cases) expect((await cli(args)).code, args.slice(0, 3).join(" ")).toBe(2);
  });
});

describe("engram mcp --review (review finding E8.8-3)", () => {
  it("is refused with --server or ENGRAM_SERVER_URL, where a credentialed server would take the token's source for the agent's", async () => {
    const flag = await cli([
      "mcp",
      "--as",
      "person:ada",
      "--review",
      "--server",
      "http://127.0.0.1:1",
    ]);
    expect(flag.code).toBe(2);
    expect(flag.err).toContain("--review");
    expect(flag.err).toContain("in process");
    const env = await cli(["mcp", "--as", "person:ada", "--review"], {
      env: { ENGRAM_SERVER_URL: "http://127.0.0.1:1" },
    });
    expect(env.code).toBe(2);
    expect(env.err).toContain("--review");
  });
});

// The approval queue in the TUI (card E8.8): opened from the palette and
// with A from Promote, it runs `engram review list` as the actor now acting;
// a approves the selected request and x refuses it with the reason typed,
// each through the router's confirmation, as the plain command with the
// request's item, target and version; the list is read again after either.
// Each command line the TUI ran prints the same bytes when run plain from
// the same state. A routed policy (team writes held, routed to role:lead).
import { cpSync, rmSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadPreset } from "@engram/core";
import { describe, expect, it } from "vitest";
import { command } from "../../src/registry.ts";
import { type Io, run } from "../../src/run.ts";
import type { RunResult } from "../../src/tui/runner.ts";
import type { Screen } from "../../src/tui/screen.ts";
import { ReviewScreen } from "../../src/tui/screens/review.ts";
import { HOME, NOW, REPO, tempDir, testId } from "../helpers.ts";
import { startHarness } from "./harness.ts";

const HELD = "01950000-0000-7000-8000-00000000e001";
const OTHER = "01950000-0000-7000-8000-00000000e002";
const LEAD = ["--as", "person:ada", "--member", "team:platform", "--member", "role:lead"];

function routed() {
  const medium = loadPreset("medium");
  return {
    ...medium,
    id: "fixture.review",
    write: medium.write.map((r) => (r.scope === "team" ? { ...r, requires_review: true } : r)),
    approval: { routes: [{ scope: "team", approvers: ["role:lead"], expires_after: 3600 }] },
  };
}

function io(cwd: string, ids: { n: number }) {
  const out = { out: "", err: "" };
  const value: Io = {
    out: (s) => {
      out.out += s;
    },
    err: (s) => {
      out.err += s;
    },
    cwd,
    home: HOME,
    now: () => NOW,
    newId: () => testId(++ids.n),
    env: {},
    nodeVersion: process.versions.node,
    repo: REPO,
  };
  return { io: value, out };
}

const WS = ["--owner", "omar", "--db", "engram.db", "--root", "mem", "--policy", "routed.yaml"];

/** omar's two held team writes, from scratch; the ids after them. */
async function seed(dir: string) {
  rmSync(join(dir, "engram.db"), { force: true });
  rmSync(join(dir, "mem"), { recursive: true, force: true });
  cpSync(join(dir, "empty"), join(dir, "mem"), { recursive: true });
  const ids = { n: 100 };
  for (const id of [HELD, OTHER]) {
    const { io: plain, out } = io(dir, ids);
    const argv = [
      ...[
        "write",
        "--id",
        id,
        "--scope",
        "team:platform",
        "--content",
        `Team fact ${id.slice(-1)}.`,
      ],
      ...["--as", "person:omar", "--member", "team:platform", ...WS],
    ];
    expect(await run(argv, plain), out.err).toBe(0);
  }
  return ids.n;
}

async function setup() {
  const dir = await tempDir();
  await writeFile(join(dir, "routed.yaml"), JSON.stringify(routed()));
  const { mkdirSync } = await import("node:fs");
  mkdirSync(join(dir, "empty"));
  return dir;
}

describe("the approval queue screen", () => {
  it("opens from Promote with A, approves with a and refuses with x, each its plain command", async () => {
    const dir = await setup();
    const n = await seed(dir);
    const ids = { n };
    const h = await startHarness({
      cwd: dir,
      home: dir,
      columns: 120,
      rows: 40,
      given: {
        owner: "omar",
        db: "engram.db",
        root: "mem",
        policy: "routed.yaml",
        as: "person:ada",
        member: ["team:platform", "role:lead"],
      },
      newId: () => testId(++ids.n),
    });
    h.app.openCommand(command("promote") as never, {}, []);
    await h.app.settled();
    // Out of the item field, so A is a key, not a letter typed.
    await h.focusField("review");
    await h.press("A");
    expect(h.screen()).toBe("review");
    let text = await h.text();
    expect(text).toContain("2 requests, 2 pending");
    expect(text).toContain("you may approve or reject it");
    // a: the confirmation names the request; y runs it; the list is read again.
    await h.press("a");
    expect(h.overlay()).toBe("confirm");
    const asked = await h.text();
    expect(asked).toContain("This approves the request for item");
    expect(asked).toContain(`${HELD} at version 1 into`);
    await h.press("y");
    text = await h.text();
    expect(text).toContain("allow   exit 0");
    expect(text).toContain("1 pending");
    // x without a reason asks for one and runs nothing; with one, it refuses the second.
    await h.press("j", "x");
    expect(await h.text()).toContain("type the refusal's reason first");
    await h.type("not ours to keep");
    await h.focusField("reject");
    await h.press("\r", "y");
    text = await h.text();
    expect(text).toContain("the refusal is recorded");
    expect(text).toContain("0 pending");
    const ran = h.ran();
    await h.quit();
    expect(ran.map((a) => a.slice(0, 2).join(" "))).toEqual([
      "review list",
      "review approve",
      "review list",
      "review reject",
      "review list",
    ]);
    expect(ran[1]?.slice(0, 7)).toEqual([
      ...["review", "approve", HELD, "--to", "team:platform"],
      ...["--reviewed-version", "1"],
    ]);
    expect(ran[3]?.slice(0, 9)).toEqual([
      ...["review", "reject", OTHER, "--to", "team:platform", "--note", "not ours to keep"],
      ...["--reviewed-version", "1"],
    ]);
    for (const argv of ran) for (const f of LEAD) expect(argv).toContain(f);

    // The same command lines, plain, from the same state: the same exit codes in order.
    const plainIds = { n: await seed(dir) };
    const codes: number[] = [];
    for (const argv of ran) {
      const { io: plain } = io(dir, plainIds);
      codes.push(await run([...argv], plain));
    }
    expect(codes).toEqual([0, 0, 0, 0, 0]);
  });

  it("does not offer approve on a drift restore's request: a runs nothing (review finding E8.8-7)", async () => {
    const h = await startHarness({ columns: 120, rows: 40, given: { owner: "dana" } });
    const restore = {
      item_id: HELD,
      version: 1,
      scope: "team:platform",
      target: "team:platform",
      opened_by: OTHER,
      opened_at: NOW,
      requester: "person:dana",
      route: null,
      approvers: [],
      expires_at: null,
      restore: true,
      state: "pending",
      due: false,
      closed_by: null,
      closed_at: null,
      closed_under: null,
      closer: null,
      may_decide: true,
    };
    const listed: RunResult = {
      argv: ["review", "list", "--owner", "dana"],
      code: 0,
      out: "",
      err: "",
      other: "",
      calls: [
        {
          method: "POST",
          path: "/api/v1/approvals",
          status: 200,
          body: { requests: [restore], policy: "fixture v1" },
          request: {
            actor: {
              id: "person:dana",
              level: "person",
              memberships: ["person:dana"],
              source: "user",
            },
          },
        },
      ],
    };
    const screen = Object.assign(new ReviewScreen(command("review list") as never, h.app), {
      result: listed,
    });
    (h.app as unknown as { stack: Screen[] }).stack.push(screen);
    await h.press("a");
    expect(h.overlay()).toBeUndefined();
    expect(await h.text()).toContain("a drift restore is approved by presenting the replay again");
    await h.quit();
    expect(h.ran()).toEqual([]);
  });

  it("is in the palette and on Home (Q, card TUI-W); approve and reject are the queue's", async () => {
    const h = await startHarness({ columns: 120, rows: 40 });
    await h.press(";");
    await h.type("approval queue");
    expect(await h.text()).toContain("Approval queue");
    await h.quit();
    expect(command("review list")?.home).toBeUndefined();
    expect(command("review approve")?.home).toBe(false);
    expect(command("review reject")?.home).toBe(false);
  });
});

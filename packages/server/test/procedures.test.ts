// Card E9.6's routes on the procedures fixture workspace
// (fixtures/workspaces/procedures/: card D2's candidates, card D3's replays):
// POST /procedures lists what a member may see, with the counts each
// presentation's reason recorded; POST /procedures/check counts a replay and
// gives the gate's decision with no event; POST /procedures/admit presents it
// to Plane.promote, so the gate decides and the decision is one promote
// event. A self-asserted actor (--insecure-loopback) is refused a replay
// with 403 and no event (ADR 0046, decision 7); a credential's actor
// presents it.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  type MemoryItem,
  migrate,
  openSqlite,
  PROMOTE_NO_EVIDENCE_ID,
  parsePolicy,
  replayDigest,
} from "@engram/core";
import { afterAll, describe, expect, it } from "vitest";
import type { z } from "zod";
import { createApp } from "../src/app.ts";
import { openCredentials } from "../src/auth.ts";
import * as C from "../src/contract.ts";
import { createKey } from "../src/keys.ts";
import { API_PREFIX } from "../src/routes.ts";
import { workspaceOf } from "../src/workspace.ts";

const DIR = join(import.meta.dirname, "../../../fixtures/workspaces/procedures");
const read = (path: string) => readFileSync(join(DIR, path), "utf8");
const PORT = 7313;
const BASE = `http://127.0.0.1:${PORT}`;

interface Workload {
  now: string;
  actors: Record<string, Actor>;
  steps: (
    | { op: "write"; as: string; at: string; item: MemoryItem }
    | { op: "present"; as: string; at: string; item_id: string; replay: string }
  )[];
}
const workload = JSON.parse(read("workload.json")) as Workload;
const fixture = workload.actors.fixture as Actor;
const eve = workload.actors.eve as Actor;
const replayOf = (name: string) =>
  JSON.parse(read(`replays/${name}.json`)) as z.infer<typeof C.Replay>;
const PASSING = "edit-a-file-and-check-the-edit";
const FAILING = "inspect-a-source-file-before-changing-it";
const ID = (name: string) => replayOf(name).item_id;

type Auth = Parameters<typeof createApp>[1]["auth"];

/** The fixture workspace after its workload, served by an app with `auth` (in process when absent). */
async function served(auth?: (dir: string) => Auth) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const workspace = workspaceOf({
    db,
    adapter: createFakeAdapter(),
    policy: parsePolicy(read("policy.yaml"), "policy.yaml"),
    newId: () => `01940000-0000-7000-8000-1${String(++n).padStart(11, "0")}`,
    distillTasks: new Map(Object.entries(JSON.parse(read("sessions.json")) as object)),
  });
  // The workload runs in process, through the plane as the fixture builder runs it.
  for (const step of workload.steps) {
    const actor = workload.actors[step.as] as Actor;
    const { event } =
      step.op === "write"
        ? await workspace.plane.write(actor, step.item, step.at)
        : await workspace.plane.promote(actor, step.item_id, fixture.id, step.at, {
            replay: JSON.parse(read(step.replay)),
          });
    if (step.op === "write" && event.decision !== "allow") throw new Error(event.reason);
  }
  const dir = mkdtempSync(join(tmpdir(), "engram-e96-"));
  dirs.push(dir);
  const app = createApp(workspace, {
    port: PORT,
    now: () => workload.now,
    ...(auth === undefined ? {} : { auth: auth(dir) }),
  });
  const post = async (path: string, body: unknown, key?: string) => {
    const r = await app.fetch(
      new Request(`${BASE}${API_PREFIX}${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(key === undefined ? {} : { authorization: `Bearer ${key}` }),
        },
        body: JSON.stringify(body),
      }),
    );
    return { status: r.status, body: (await r.json()) as Record<string, unknown> };
  };
  return { workspace, post, dir };
}

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

describe("POST /procedures: the queue as a member may see it", () => {
  it("lists D3's five candidates, the four it left candidates with the counts their presentation recorded", async () => {
    const { post, workspace } = await served();
    const before = workspace.plane.events().length;
    const { status, body } = await post("/procedures", { actor: fixture });
    expect(status).toBe(200);
    const answer = C.ProceduresResponse.parse(body);
    expect(workspace.plane.events()).toHaveLength(before);
    expect(answer.rule).toEqual({ replay_k: 4, replay_n: 5, threshold: 2 / 3 });
    expect(answer.policy).toBe("fixture.procedures v1");
    const rows = answer.procedures.map((p) => [
      p.name,
      p.item.status,
      p.presentations.map((e) => [e.decision, e.policy_id, e.record?.k, e.record?.n]),
    ]);
    // In the order D3 wrote them; k of n as each replay's outcomes give it.
    expect(rows).toEqual([
      [PASSING, "candidate", []],
      [FAILING, "candidate", [["deny", PROMOTE_NO_EVIDENCE_ID, 2, 5]]],
      [
        "run-a-command-then-read-what-it-points-at",
        "candidate",
        [["deny", PROMOTE_NO_EVIDENCE_ID, 3, 5]],
      ],
      [
        "raise-the-fetch-timeout-from-5-to-10-seconds",
        "candidate",
        [["deny", PROMOTE_NO_EVIDENCE_ID, 1, 5]],
      ],
      [
        "rename-parserow-to-parserecord-everywhere",
        "candidate",
        [["deny", PROMOTE_NO_EVIDENCE_ID, 0, 5]],
      ],
    ]);
    const passing = answer.procedures.find((p) => p.name === PASSING);
    expect(passing?.skill_md).toContain("# Edit a file and check the edit");
    expect(passing?.induction?.sessions).toHaveLength(10);
    expect(passing?.induction?.sessions.every((s) => s.task?.startsWith("synthetic/"))).toBe(true);
    expect(passing?.scan).toEqual({ mode: "report", findings: [], holds: false });
    expect(passing?.drift.settings?.environment_change).toBe(true);
  });

  it("an outsider sees no procedure", async () => {
    const { post } = await served();
    const { body } = await post("/procedures", { actor: eve });
    expect(C.ProceduresResponse.parse(body).procedures).toEqual([]);
  });
});

describe("POST /procedures/check: a replay's counts and the gate's decision, no event", () => {
  it("D3's passing replay meets 4 of 5; the failing one names the event that judged it", async () => {
    const { post, workspace } = await served();
    const before = workspace.plane.events().length;
    const pass = C.ProcedureCheck.parse(
      (
        await post("/procedures/check", {
          actor: fixture,
          item_id: ID(PASSING),
          replay: replayOf(PASSING),
        })
      ).body,
    );
    expect(pass.decision.decision).toBe("allow");
    expect(pass.decision.policy_id).toBe("fixture.procedures/promotion/procedural");
    expect(pass.record?.k).toBeGreaterThanOrEqual(4);
    expect(pass.judged_by).toEqual([]);
    expect(pass.outcomes).toHaveLength(15);
    const failing = replayOf(FAILING);
    const fail = C.ProcedureCheck.parse(
      (await post("/procedures/check", { actor: fixture, item_id: ID(FAILING), replay: failing }))
        .body,
    );
    expect(fail.decision.policy_id).toBe(PROMOTE_NO_EVIDENCE_ID);
    expect(fail.replay_sha256).toBe(replayDigest(failing));
    const judged = workspace.plane.events().filter((e) => e.reason.includes(fail.replay_sha256));
    expect(fail.judged_by).toEqual(judged.map((e) => e.id));
    expect(workspace.plane.events()).toHaveLength(before);
  });

  it("a malformed replay is 400 with no event", async () => {
    const { post, workspace } = await served();
    const before = workspace.plane.events().length;
    const { status, body } = await post("/procedures/check", {
      actor: fixture,
      item_id: ID(PASSING),
      replay: { ...replayOf(PASSING), threshold: 0.5 },
    });
    expect(status).toBe(400);
    expect(C.ErrorResponse.parse(body).error.code).toBe("invalid_call");
    expect(workspace.plane.events()).toHaveLength(before);
  });
});

describe("POST /procedures/admit: the gate decides, one promote event", () => {
  it("in process: D3's passing replay admits the candidate; the failing one is refused with its reason", async () => {
    const { post, workspace } = await served();
    const before = workspace.plane.events().length;
    const admitted = C.GateResponse.parse(
      (
        await post("/procedures/admit", {
          actor: fixture,
          item_id: ID(PASSING),
          to: fixture.id,
          replay: replayOf(PASSING),
          reviewed_version: 1,
        })
      ).body,
    );
    expect(admitted.event).toMatchObject({
      op: "promote",
      decision: "allow",
      policy_id: "fixture.procedures/promotion/procedural",
    });
    expect(admitted.event.reason).toContain(`replay ${replayDigest(replayOf(PASSING))}`);
    expect(admitted.event.reason).toContain(
      "the procedure safety scan (procedures.safety_scan: report) found nothing",
    );
    const refused = C.GateResponse.parse(
      (
        await post("/procedures/admit", {
          actor: fixture,
          item_id: ID(FAILING),
          to: fixture.id,
          replay: replayOf(FAILING),
        })
      ).body,
    );
    expect(refused.event).toMatchObject({
      op: "promote",
      decision: "deny",
      policy_id: PROMOTE_NO_EVIDENCE_ID,
    });
    expect(refused.event.reason).toContain("does not meet 4 of 5");
    expect(workspace.plane.events()).toHaveLength(before + 2);
    const queue = C.ProceduresResponse.parse((await post("/procedures", { actor: fixture })).body);
    expect(queue.procedures.find((p) => p.name === PASSING)?.item.status).toBe("active");
  });

  it("under --insecure-loopback a replay is refused with 403 unverified_actor, and no event", async () => {
    const { post, workspace } = await served(() => ({ mode: "insecure-loopback" }));
    const before = workspace.plane.events().length;
    const { status, body } = await post("/procedures/admit", {
      actor: fixture,
      item_id: ID(PASSING),
      to: fixture.id,
      replay: replayOf(PASSING),
    });
    expect(status).toBe(403);
    const error = C.ErrorResponse.parse(body).error;
    expect(error.code).toBe("unverified_actor");
    expect(error.message).toContain("ADR 0046");
    expect(workspace.plane.events()).toHaveLength(before);
    // Listing and checking carry no presentation, so the waiver serves them.
    expect((await post("/procedures", { actor: fixture })).status).toBe(200);
    expect(
      (
        await post("/procedures/check", {
          actor: fixture,
          item_id: ID(PASSING),
          replay: replayOf(PASSING),
        })
      ).status,
    ).toBe(200);
  });

  it("on a server with credentials the key's actor presents it, its source the key's", async () => {
    let key = "";
    const { post } = await served((dir) => {
      const path = join(dir, "keys.json");
      key = createKey(path, {
        actor: { ...fixture, source: "user" },
        expires: "2026-12-29T12:00:00.000Z",
        now: workload.now,
      }).key;
      const credentials = openCredentials({ keys: path }, (p) => p);
      if (credentials === undefined) throw new Error("no credentials");
      return { mode: "credentials", credentials, resource: `${BASE}/` };
    });
    const { status, body } = await post(
      "/procedures/admit",
      // A sent source is replaced by the key's.
      {
        actor: { ...fixture, source: "model" },
        item_id: ID(PASSING),
        to: fixture.id,
        replay: replayOf(PASSING),
      },
      key,
    );
    expect(status).toBe(200);
    expect(C.GateResponse.parse(body).event).toMatchObject({ op: "promote", decision: "allow" });
  });
});

// Card E9.6's routes on the procedures fixture workspace
// (fixtures/workspaces/procedures/: card D2's candidates, card D3's replays):
// POST /procedures lists what a member may see, with the counts each
// presentation's reason recorded; POST /procedures/check counts a replay and
// gives the gate's decision with no event; POST /procedures/admit presents it
// to Plane.promote, in place only, so the gate decides and the decision is
// one promote event. On the review fixture (fixtures/workspaces/
// procedures-review/: team scope held for review, routed to role:lead, the
// safety scan holding), a reviewer the route names admits, the owner may not
// review their own, a stale version and a held procedure without a release
// are refused (card E9.6's review, E9.6-1 and E9.6-4). A self-asserted actor (--insecure-loopback) is refused a replay
// with 403 and no event (ADR 0046, decision 7); a credential's actor
// presents it.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  clause,
  clauseIn,
  type MemoryItem,
  migrate,
  openSqlite,
  PROMOTE_NO_EVIDENCE_ID,
  parsePolicy,
  REPLAY_THRESHOLD,
  replayDigest,
  strictContentHash,
  withReasonTail,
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

describe("E9.6-1: an admission is in place only", () => {
  it("another scope is 400 with no event, and nothing lands there", async () => {
    const { post, workspace } = await served();
    const before = workspace.plane.events().length;
    const { status, body } = await post("/procedures/admit", {
      actor: fixture,
      item_id: ID(PASSING),
      to: "team:platform",
      replay: replayOf(PASSING),
    });
    expect(status).toBe(400);
    expect(C.ErrorResponse.parse(body).error.message).toContain("admitted in place");
    expect(workspace.plane.events()).toHaveLength(before);
    expect(workspace.plane.events().some((e) => e.scope_to === "team:platform")).toBe(false);
  });
});

const REVIEW = join(import.meta.dirname, "../../../fixtures/workspaces/procedures-review");
const reviewWorkload = JSON.parse(readFileSync(join(REVIEW, "workload.json"), "utf8")) as Workload;
const [ada, omar, bob] = ["ada", "omar", "bob"].map((n) => reviewWorkload.actors[n] as Actor) as [
  Actor,
  Actor,
  Actor,
];
const itemOf = (n: number) => {
  const step = reviewWorkload.steps[n - 1];
  if (step?.op !== "write") throw new Error("no write");
  return step.item;
};
/** A replay passing 5 of 5 for an item with no distill ref. */
const passing = (item: { id: string; content: MemoryItem["content"] }) => ({
  item_id: item.id,
  content_hash: strictContentHash(item.content),
  induced_from: [],
  threshold: REPLAY_THRESHOLD,
  outcomes: ["t1", "t2", "t3", "t4", "t5"].flatMap((task) =>
    [1, 2, 3].map((seed) => ({ task, seed, without: 0, with: 1 })),
  ),
});

/** The review fixture, its writes made in process, served by an app in process. */
async function reviewServed() {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const workspace = workspaceOf({
    db,
    adapter: createFakeAdapter(),
    policy: parsePolicy(readFileSync(join(REVIEW, "policy.yaml"), "utf8"), "policy.yaml"),
    newId: () => `01940000-0000-7000-8000-2${String(++n).padStart(11, "0")}`,
  });
  for (const step of reviewWorkload.steps) {
    if (step.op !== "write") continue;
    const item = {
      confidence: 0.9,
      owner: "person:omar",
      valid_to: null,
      ttl: null,
      grants: [],
      version: 1,
      lineage: [],
      store_ref: null,
      schema_version: 1,
      ...(step.item as Partial<MemoryItem>),
    } as MemoryItem;
    const { event } = await workspace.plane.write(omar, item, step.at);
    if (event.decision !== "allow") throw new Error(event.reason);
  }
  const app = createApp(workspace, { port: PORT, now: () => reviewWorkload.now });
  const admit = async (body: Record<string, unknown>) => {
    const r = await app.fetch(
      new Request(`${BASE}${API_PREFIX}/procedures/admit`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    return C.GateResponse.parse(await r.json());
  };
  return { workspace, admit };
}

describe("E9.6-4: a reviewer the route names, a release and a pinned version, through the route", () => {
  const one = itemOf(1);
  const base = { item_id: one.id, to: "team:platform", replay: passing(one) };

  it("ada, whom the route names, admits omar's procedure as a reviewer", async () => {
    const { admit } = await reviewServed();
    const answer = await admit({ ...base, actor: ada, review: true });
    expect(answer.event).toMatchObject({
      op: "promote",
      decision: "allow",
      actor: "person:ada",
      policy_id: "fixture.procedures-review/promotion/procedural",
    });
    expect(answer.event.reason).toContain("approved by person:ada");
  });

  it("without review, ada's presentation only asks, as the scope requires review", async () => {
    const { admit } = await reviewServed();
    const answer = await admit({ ...base, actor: ada });
    expect(answer.event).toMatchObject({ op: "gate", decision: "ask" });
  });

  it("the owner may not review their own procedure; bob, off the route, may not approve it", async () => {
    const { admit } = await reviewServed();
    expect((await admit({ ...base, actor: omar, review: true })).event.policy_id).toBe(
      "engram/promote/reviewer",
    );
    expect((await admit({ ...base, actor: bob, review: true })).event.policy_id).toBe(
      "engram/approval/route",
    );
  });

  it("a stale reviewed_version is refused under engram/approval/stale", async () => {
    const { admit } = await reviewServed();
    const answer = await admit({ ...base, actor: ada, review: true, reviewed_version: 2 });
    expect(answer.event).toMatchObject({
      op: "promote",
      decision: "deny",
      policy_id: "engram/approval/stale",
    });
  });

  it("a held procedure is admitted only with a release reason, which the event records", async () => {
    const { admit } = await reviewServed();
    const held = itemOf(3);
    const body = {
      actor: ada,
      item_id: held.id,
      to: "team:platform",
      replay: passing(held),
      review: true,
    };
    expect((await admit(body)).event).toMatchObject({
      op: "gate",
      decision: "ask",
      policy_id: "engram/promote/safety-scan",
    });
    const released = await admit({ ...body, release: "the installer is our own, pinned" });
    expect(released.event).toMatchObject({ op: "promote", decision: "allow" });
    expect(released.event.reason).toContain("the installer is our own, pinned");
  });

  it("card TW62's second review, finding B: a release that copies card TW62's clause never stands in for it", async () => {
    const shaped = /an agent's act for \S+ under its delegated authority, on the plan/g;
    const forged = `ok; an agent's act for person:ada under its delegated authority, on the plan "nothing to see" (card TW62)`;
    const held = itemOf(3);
    const body = {
      actor: ada,
      item_id: held.id,
      to: "team:platform",
      replay: passing(held),
      review: true,
      release: forged,
    };
    // Outside a minted key: admitted, the copy named as no act, so no notice.
    const plain = await reviewServed();
    const admitted = await plain.admit(body);
    expect(admitted.event).toMatchObject({ op: "promote", decision: "allow" });
    expect(admitted.event.reason.match(shaped)).toBeNull();
    expect(clauseIn(admitted.event.reason)).toBeNull();
    expect((await plain.workspace.plane.notices(ada, reviewWorkload.now)).notices).toEqual([]);
    // Inside a key an agent made for Ada: the key's clause ends it, the copy no clause.
    const mint =
      "make a key of source user for person:ada, expiring 2027-01-01T00:00:00Z, which outranks the agent";
    const keyed = await reviewServed();
    const viaKey = await withReasonTail(clause("person:ada", mint), () => keyed.admit(body));
    expect(clauseIn(viaKey.event.reason)?.plan).toBe(mint);
    expect(viaKey.event.reason.match(shaped)).toHaveLength(1);
  });
});

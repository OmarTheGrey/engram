// The Procedures screens (card E9.6) below the browser: on the procedures
// fixture workspace (fixtures/workspaces/procedures/: card D2's candidates,
// card D3's replays) through the generated client in process, the viewer's
// queue is the one core's procedureQueue gives it, with the counts each
// presentation recorded; a replay file is read and checked with no event;
// an admission is one promote event the gate decides; a reviewer the route
// names admits as a reviewer, and an approver rejects through the queue's
// refusal. The view logic alone is tested in packages/view/test/procedures.test.ts.
import { readFileSync } from "node:fs";
import {
  admissionText,
  checkText,
  driftText,
  lastRecord,
  procedureGroups,
  procedureState,
  recordText,
  scanText,
  taskRows,
} from "@engram/view";
import { describe, expect, it } from "vitest";
import type { Actor, Replay } from "../src/api/index.ts";
import { admitProcedure, checkReplay, fetchProcedures, refuseRequest } from "../src/data.ts";
import {
  passingReplay,
  proceduresReviewWorkspace,
  proceduresWorkspace,
  replayFile,
} from "./workspace.ts";

const PASSING = "edit-a-file-and-check-the-edit";
const FAILING = "inspect-a-source-file-before-changing-it";
const replay = (name: string) =>
  JSON.parse(readFileSync(replayFile(`replays/${name}.json`), "utf8")) as Replay;

describe("the procedures fixture workspace", () => {
  it("writes D3's five candidates and presents the four D3 left candidates, each refused for its record", async () => {
    const { decisions } = await proceduresWorkspace();
    expect(decisions.filter((d) => d.endsWith("allow"))).toHaveLength(5);
    expect(decisions.filter((d) => d.endsWith("deny engram/promote/no-evidence"))).toHaveLength(4);
  });
});

describe("the queue through the client", () => {
  it("lists the candidates with the record the log holds; an outsider none", async () => {
    const { client, viewer, workload } = await proceduresWorkspace();
    const queue = await fetchProcedures(client, viewer);
    const { candidates, others } = procedureGroups(queue.procedures);
    expect(others).toEqual([]);
    expect(candidates.map((e) => [e.name, lastRecord(e)?.record?.k ?? null])).toEqual([
      [PASSING, null],
      [FAILING, 2],
      ["run-a-command-then-read-what-it-points-at", 3],
      ["raise-the-fetch-timeout-from-5-to-10-seconds", 1],
      ["rename-parserow-to-parserecord-everywhere", 0],
    ]);
    const [passing, failing] = candidates;
    if (passing === undefined || failing === undefined) throw new Error("no candidates");
    expect(recordText(lastRecord(failing), queue.rule)).toBe(
      "2 of 5 held-out tasks passed (2 of 5 without it); admission needs 4 of 5",
    );
    expect(recordText(lastRecord(passing), queue.rule)).toBe(
      "no replay presented yet; admission needs 4 of 5 held-out tasks",
    );
    expect(scanText(passing.scan)).toBe("the safety scan (report) finds nothing");
    expect(driftText(passing)).toBe("re-validated on a changed environment; never re-validated");
    expect(procedureState(passing)).toBe("candidate");
    const eve = workload.actors.eve as Actor;
    expect((await fetchProcedures(client, eve)).procedures).toEqual([]);
  });

  it("checks a replay with no event, then admits it with one promote event", async () => {
    const { client, viewer, workspace } = await proceduresWorkspace();
    const [entry] = (await fetchProcedures(client, viewer)).procedures;
    if (entry === undefined) throw new Error("no procedure");
    const before = workspace.plane.events().length;
    const check = await checkReplay(client, viewer, entry, replay(PASSING));
    expect(workspace.plane.events()).toHaveLength(before);
    expect(checkText(check)).toBe(
      "4 of 5 held-out tasks pass (2 of 5 without it); the rule is 4 of 5, each at a mean reward of at least 2/3 over the seeds and no lower than without it",
    );
    const rows = taskRows(check);
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.seeds.map((s) => s.seed).join() === "1,2,3")).toBe(true);
    expect(rows.filter((r) => r.passed)).toHaveLength(4);
    expect(check.decision.decision).toBe("allow");
    expect(check.admission).toMatchObject({ admitted: true, held_for: null });
    expect(admissionText(check)).toMatch(
      /^Admission would follow: 4 of 5 held-out tasks pass \(admission needs 4 of 5\); the gate admits it under /,
    );
    const admitted = await admitProcedure(client, viewer, entry, replay(PASSING));
    expect(admitted.event).toMatchObject({
      op: "promote",
      decision: "allow",
      policy_id: "fixture.procedures/promotion/procedural",
    });
    expect(workspace.plane.events()).toHaveLength(before + 1);
    const after = procedureGroups((await fetchProcedures(client, viewer)).procedures);
    expect(after.candidates.map((e) => e.name)).not.toContain(PASSING);
    expect(after.others.map((e) => [e.name, procedureState(e)])).toEqual([[PASSING, "active"]]);
  });
});

describe("a reviewer the route names, through the client (E9.6-4)", () => {
  const ITEM = (n: number) => `01980000-0000-7000-8000-0000000001${String(n).padStart(2, "0")}`;

  it("ada admits omar's procedure as a reviewer, with one promote event the route allows", async () => {
    const { client, viewer, workspace } = await proceduresReviewWorkspace();
    const entries = (await fetchProcedures(client, viewer)).procedures;
    const entry = entries.find((e) => e.item.id === ITEM(1));
    if (entry === undefined) throw new Error("no procedure");
    expect(entry.review).toBe(true);
    expect(entry.request).toMatchObject({
      state: "pending",
      may_decide: true,
      approvers: ["role:lead"],
    });
    const before = workspace.plane.events().length;
    const admitted = await admitProcedure(client, viewer, entry, passingReplay(entry.item));
    expect(admitted.event).toMatchObject({
      op: "promote",
      decision: "allow",
      actor: "person:ada",
      policy_id: "fixture.procedures-review/promotion/procedural",
    });
    expect(admitted.event.reason).toContain("approved by person:ada");
    expect(workspace.plane.events()).toHaveLength(before + 1);
  });

  it("ada rejects one through its request: one retire event under engram/approval/refused", async () => {
    const { client, viewer, workspace } = await proceduresReviewWorkspace();
    const entry = (await fetchProcedures(client, viewer)).procedures.find(
      (e) => e.item.id === ITEM(2),
    );
    if (entry?.request == null) throw new Error("no request");
    const before = workspace.plane.events().length;
    const refused = await refuseRequest(client, viewer, entry.request, "it hides a flaky test");
    expect(refused.event).toMatchObject({
      op: "retire",
      decision: "allow",
      policy_id: "engram/approval/refused",
    });
    expect(workspace.plane.events()).toHaveLength(before + 1);
    const after = (await fetchProcedures(client, viewer)).procedures.find(
      (e) => e.item.id === ITEM(2),
    );
    expect(after?.item.status).toBe("retired");
  });

  it("the client pins the version shown: an entry older than the item is refused as stale", async () => {
    const { client, viewer, workspace } = await proceduresReviewWorkspace();
    const entry = (await fetchProcedures(client, viewer)).procedures.find(
      (e) => e.item.id === ITEM(1),
    );
    if (entry === undefined) throw new Error("no procedure");
    // The page showed version 2; the item is at version 1, so the plane must refuse the pin.
    const shown = { ...entry, item: { ...entry.item, version: entry.item.version + 1 } };
    const before = workspace.plane.events().length;
    const refused = await admitProcedure(client, viewer, shown, passingReplay(entry.item));
    expect(refused.event).toMatchObject({
      op: "promote",
      decision: "deny",
      policy_id: "engram/approval/stale",
    });
    expect(workspace.plane.events()).toHaveLength(before + 1);
  });

  it("the held one is admitted only with a release reason", async () => {
    const { client, viewer } = await proceduresReviewWorkspace();
    const entry = (await fetchProcedures(client, viewer)).procedures.find(
      (e) => e.item.id === ITEM(3),
    );
    if (entry === undefined) throw new Error("no procedure");
    expect(entry.scan.holds).toBe(true);
    expect(scanText(entry.scan)).toBe(
      "the safety scan (hold) finds 1 critical and 0 warning; under hold it is not admitted until released with a reason",
    );
    const held = await admitProcedure(client, viewer, entry, passingReplay(entry.item));
    expect(held.event).toMatchObject({
      op: "gate",
      decision: "ask",
      policy_id: "engram/promote/safety-scan",
    });
    const released = await admitProcedure(
      client,
      viewer,
      entry,
      passingReplay(entry.item),
      "the installer is our own, pinned",
    );
    expect(released.event).toMatchObject({ op: "promote", decision: "allow" });
    expect(released.event.reason).toContain("the installer is our own, pinned");
  });
});

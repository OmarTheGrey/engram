// The Procedures screens (card E9.6) below the browser: on the procedures
// fixture workspace (fixtures/workspaces/procedures/: card D2's candidates,
// card D3's replays) through the generated client in process, the viewer's
// queue is the one core's procedureQueue gives it, with the counts each
// presentation recorded; a replay file is read and checked with no event;
// an admission is one promote event the gate decides. And the screens' view
// logic (@engram/view's procedures.ts): the routes, the rows, the labels.
import { readFileSync } from "node:fs";
import {
  checkText,
  driftText,
  lastRecord,
  PROCEDURES_HASH,
  parseProceduresRoute,
  parseReplay,
  procedureGroups,
  procedureHref,
  procedureState,
  recordText,
  scanText,
  taskRows,
} from "@engram/view";
import { describe, expect, it } from "vitest";
import type { Actor, Replay } from "../src/api/index.ts";
import { admitProcedure, checkReplay, fetchProcedures } from "../src/data.ts";
import { proceduresWorkspace, replayFile } from "./workspace.ts";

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

describe("the screens' view logic", () => {
  it("reads the pages from the location hash", () => {
    expect(parseProceduresRoute(PROCEDURES_HASH)).toEqual({ page: "queue" });
    expect(parseProceduresRoute(procedureHref("a b"))).toEqual({
      page: "procedure",
      itemId: "a b",
    });
    expect(parseProceduresRoute("#/queue")).toBeNull();
    expect(parseProceduresRoute("#/procedures/%E0")).toBeNull();
  });

  it("reads a replay file, or says why it holds none", () => {
    expect(parseReplay("{")).toBe("the file is not JSON");
    expect(parseReplay("[]")).toBe("the file holds no replay object");
    expect(parseReplay("{}")).toBe("the file holds no replay: it needs item_id and outcomes");
    expect(parseReplay(JSON.stringify(replay(PASSING)))).toEqual(replay(PASSING));
  });

  it("labels a withheld scan and a scan that holds", () => {
    expect(scanText({ mode: "off", findings: null, holds: null })).toBe(
      "the safety scan is off under this policy",
    );
    expect(scanText({ mode: "hold", findings: null, holds: null })).toContain(
      "its findings are shown to the procedure's reviewers",
    );
    const finding = {
      rule: "fetch-pipe-shell",
      class: "shell-injection" as const,
      severity: "critical" as const,
      field: "body",
      start: 1,
      end: 9,
    };
    expect(scanText({ mode: "hold", findings: [finding], holds: true })).toBe(
      "the safety scan (hold) finds 1 critical and 0 warning; under hold it is not admitted until released with a reason",
    );
  });
});

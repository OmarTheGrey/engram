// The diff screen (card E8.10) below the browser: on its fixture workspace
// (fixtures/workspaces/diff/, team:core's known history) through the
// generated client in process, the viewer's diff between 2026-11-01 and now
// is core's scopeDiff; the view logic (@engram/view's diff.ts) reads the form,
// lays out the sections and words each cause; an outsider is refused; the
// diff appends no event.
import {
  causeText,
  countsText,
  DIFF_HASH,
  diffRow,
  diffSections,
  lastVisitKey,
  pointFrom,
  sideText,
  withheldText,
} from "@engram/view";
import { describe, expect, it } from "vitest";
import type { Actor, DiffEntry } from "../src/api/index.ts";
import { fetchDiff } from "../src/data.ts";
import { diffWorkspace } from "./workspace.ts";

const id = (n: number) => `01950000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const FROM = { at: "2026-11-01T00:00:00.000Z" };

describe("the diff screen's workspace", () => {
  it("holds team:core's known history, every write allowed", async () => {
    const { decisions } = await diffWorkspace();
    expect(decisions.every((d) => d.endsWith(" allow"))).toBe(true);
    expect(decisions).toHaveLength(12);
  });

  it("gives the viewer two added, two removed and one changed item between 2026-11-01 and now", async () => {
    const { client, viewer } = await diffWorkspace();
    const diff = await fetchDiff(client, viewer, "team:core", FROM);
    expect(diff.counts).toEqual({ added: 2, removed: 2, changed: 1, unchanged: 1 });
    expect(diffSections(diff).map((s) => [s.title, s.rows.map((r) => r.itemId)])).toEqual([
      ["Added", [id(5), id(9)]],
      ["Removed", [id(3), id(4)]],
      ["Changed", [id(1)]],
    ]);
    expect(countsText(diff)).toBe("2 added, 2 removed, 1 changed, 1 unchanged.");
    expect(diff.from && sideText(diff.from)).toBe(
      "at 2026-11-01T00:00:00.000Z: the log to seq 7, judged at 2026-11-01T00:00:00.000Z; 4 items you could read",
    );
  });

  it("never counts the item valid only between the points, the candidate, or another scope's items", async () => {
    const { client, viewer } = await diffWorkspace();
    const text = JSON.stringify(await fetchDiff(client, viewer, "team:core", FROM));
    for (const n of [6, 7, 8, 10]) expect(text).not.toContain(id(n));
    for (const words of ["Hack week", "monorepo", "late on-call", "private note"])
      expect(text).not.toContain(words);
  });

  it("a changed row carries its field changes, content as a text diff", async () => {
    const { client, viewer } = await diffWorkspace();
    const diff = await fetchDiff(client, viewer, "team:core", FROM);
    const changed = diffSections(diff)[2]?.rows[0];
    expect(changed?.fields.map((f) => [f.label, f.text])).toEqual([
      ["content", true],
      ["version", false],
    ]);
    expect(changed?.fields[0]?.before).toBe("The release freeze starts on Friday.");
    expect(changed?.fields[1]).toMatchObject({ before: "1", after: "2" });
  });

  it("a removed row closed now says why and that its version is withheld, without its content", async () => {
    const { client, viewer } = await diffWorkspace();
    const diff = await fetchDiff(client, viewer, "team:core", FROM);
    const [retired, ended] = diffSections(diff)[1]?.rows ?? [];
    expect(retired).toMatchObject({
      content: null,
      cause: "not active at the second point (a candidate, or retired)",
    });
    expect(retired?.withheld).toContain("The version at the first point is withheld");
    expect(ended?.cause).toBe("outside its validity window at the second point");
    expect(JSON.stringify(diff)).not.toContain("staging cluster");
  });

  it("refuses an outsider, and appends no event", async () => {
    const { client, viewer, workload, workspace } = await diffWorkspace();
    const logged = workspace.plane.events().length;
    const eve = workload.actors.eve as Actor;
    const refused = await fetchDiff(client, eve, "team:core", FROM);
    expect(refused).toMatchObject({ answered: false, entries: [], from: null });
    await fetchDiff(client, viewer, "team:core");
    expect(workspace.plane.events()).toHaveLength(logged);
  });
});

describe("the diff view's logic", () => {
  it("reads a point from the form: the default, a seq, a day or a time", () => {
    expect(pointFrom("default", "anything")).toBeUndefined();
    expect(pointFrom("seq", " 7 ")).toEqual({ seq: 7 });
    expect(pointFrom("seq", "-1")).toEqual({ seq: -1 });
    expect(pointFrom("seq", "-2")).toMatch(/whole number/);
    expect(pointFrom("seq", "x")).toMatch(/whole number/);
    expect(pointFrom("at", "2026-11-01")).toEqual({ at: "2026-11-01T00:00:00.000Z" });
    expect(pointFrom("at", "2026-11-01T12:00:00Z")).toEqual({ at: "2026-11-01T12:00:00Z" });
    expect(pointFrom("at", "yesterday")).toMatch(/UTC/);
    expect(pointFrom("at", "")).toMatch(/Give a time/);
  });

  it("words every cause and every withheld side", () => {
    const of = (change: DiffEntry["change"], cause: DiffEntry["cause"]) =>
      causeText({ change, cause });
    expect(of("added", "absent")).toBe("new: not in the log at the first point");
    expect(of("removed", "erased")).toMatch(/erased at an offboarding/);
    expect(of("removed", "moved")).toBe("in another scope at the second point");
    expect(of("added", "expired")).toBe("past its ttl at the first point");
    expect(of("changed", null)).toBe("readable at both points, and changed");
    expect(withheldText([])).toBeNull();
    expect(withheldText(["before", "after"])).toMatch(/^Both versions are withheld/);
    expect(withheldText(["after"])).toMatch(/^The version at the second point is withheld/);
  });

  it("a changed row with a withheld side lists no field values", () => {
    const row = diffRow({
      item_id: id(1),
      change: "changed",
      before: null,
      after: null,
      withheld: ["before", "after"],
      cause: null,
      fields: [],
    });
    expect(row).toMatchObject({ fields: [], fieldsWithheld: true, content: null });
  });

  it("keeps the last visit per viewer and scope, under the screen's hash", () => {
    expect(DIFF_HASH).toBe("#/diff");
    expect(lastVisitKey("person:dana", "team:core")).toBe(
      "engram.diff.visit:person:dana:team:core",
    );
  });
});

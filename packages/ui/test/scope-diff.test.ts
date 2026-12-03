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
  fieldText,
  forgetsVisit,
  lastVisitKey,
  pointFrom,
  sideText,
  visitToRemember,
  withheldText,
} from "@engram/view";
import { describe, expect, it } from "vitest";
import type { Actor, DiffEntry } from "../src/api/index.ts";
import { fetchDiff } from "../src/data.ts";
import { readVisit, type StorageOf, writeVisit } from "../src/visit.ts";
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
    // Seq 7 is eve's note, which dana does not see: the side names dana's seq 6 (E8.10-1).
    expect(diff.from && sideText(diff.from)).toBe(
      "at 2026-11-01T00:00:00.000Z: the log to seq 6, judged at 2026-11-01T00:00:00.000Z; 4 items you could read",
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

describe("the diff screen's fix pass (review of card E8.10)", () => {
  it("keeps a visit only from a comparison up to now (E8.10-5)", async () => {
    const { client, viewer, workload } = await diffWorkspace();
    const toNow = await fetchDiff(client, viewer, "team:core", FROM);
    expect(visitToRemember("default", toNow)).toBe("2026-11-05T12:00:00.000Z");
    const past = await fetchDiff(client, viewer, "team:core", FROM, {
      at: "2026-11-03T00:00:00.000Z",
    });
    expect(visitToRemember("at", past)).toBeNull();
    expect(visitToRemember("seq", toNow)).toBeNull();
    const refused = await fetchDiff(client, workload.actors.eve as Actor, "team:core");
    expect(visitToRemember("default", refused)).toBeNull();
  });

  it("reads and keeps visits through storage that works, and keeps nothing through storage that throws (E8.10-8)", () => {
    const kept = new Map<string, string>();
    const working: StorageOf = () => ({
      getItem: (k) => kept.get(k) ?? null,
      setItem: (k, v) => void kept.set(k, v),
      removeItem: (k) => void kept.delete(k),
    });
    writeVisit(working, "person:dana", "team:core", "2026-11-05T12:00:00.000Z");
    expect(readVisit(working, "person:dana", "team:core")).toBe("2026-11-05T12:00:00.000Z");
    expect(readVisit(working, "person:dana", "person:dana")).toBeNull();
    writeVisit(working, "person:dana", "team:core", null);
    expect(kept.size).toBe(0);
    const refusing: StorageOf = () => {
      throw new Error("SecurityError: storage is disabled");
    };
    const failing: StorageOf = () => ({
      getItem: () => {
        throw new Error("quota");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("quota");
      },
    });
    for (const storage of [refusing, failing]) {
      expect(readVisit(storage, "person:dana", "team:core")).toBeNull();
      expect(() => writeVisit(storage, "person:dana", "team:core", "x")).not.toThrow();
      expect(() => writeVisit(storage, "person:dana", "team:core", null)).not.toThrow();
    }
  });

  it("writes every part of a provenance that can differ (E8.10-7)", async () => {
    const { client, viewer } = await diffWorkspace();
    const diff = await fetchDiff(client, viewer, "team:core", FROM);
    const item = diff.entries.find((e) => e.change === "changed")?.after;
    if (!item) throw new Error("no changed item");
    const other = { ...item, provenance: { ...item.provenance, hash: `sha256:${"1".repeat(64)}` } };
    expect(fieldText(other, "provenance")).not.toBe(fieldText(item, "provenance"));
    const withModel = {
      ...item,
      provenance: { ...item.provenance, model: "openai/m1", session_entry_id: "e7" },
    };
    expect(fieldText(withModel, "provenance")).toContain("model openai/m1");
    expect(fieldText(withModel, "provenance")).toContain("session entry e7");
  });
});

describe("a refused comparison and the kept visit (verification V-2)", () => {
  const KEPT = "2026-11-05T12:00:00.000Z";
  it("forgets the kept visit only when the server refuses it as after now, comparing to now", async () => {
    const { client, viewer } = await diffWorkspace();
    const refusal = async (from: { at: string }, to?: { at: string }) => {
      try {
        await fetchDiff(client, viewer, "team:core", from, to);
      } catch (e) {
        return e as { status: number; message: string };
      }
      throw new Error("not refused");
    };
    const later = "2026-11-06T00:00:00.000Z";
    const afterNow = await refusal({ at: later });
    expect(forgetsVisit(afterNow.status, afterNow.message, "at", later, "default", later)).toBe(
      true,
    );
    const reversed = await refusal({ at: KEPT }, { at: "2026-11-05T00:00:00.000Z" });
    expect(forgetsVisit(reversed.status, reversed.message, "at", KEPT, "at", KEPT)).toBe(false);
    expect(forgetsVisit(400, `x ${KEPT} is after now`, "at", KEPT, "at", KEPT)).toBe(false);
    expect(forgetsVisit(400, `x ${KEPT} is after now`, "at", "2026-11-01", "default", KEPT)).toBe(
      false,
    );
  });
});

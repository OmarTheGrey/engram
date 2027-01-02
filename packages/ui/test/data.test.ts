// What the inspector asks the server (cards E8.5 and E8.6), on the fixture
// workspace through the generated client in process: the lanes are a read
// through the plane (the timeline that follows shows its read event, and the
// lanes hold nothing the plane's read did not return), the timeline is what
// core's visibleEvents gives the viewer, and the explain view's filtered count
// is the read event's.
import { keepChain, readCounts, rollupReads } from "@engram/core";
import { createApp, workspaceOf } from "@engram/server";
import { COUNTS_NOT_ANSWERED, rolledUpLine } from "@engram/view";
import { describe, expect, it } from "vitest";
import { fixedSigner, seededKeeper } from "../../core/test/helpers/chain.ts";
import type { Actor } from "../src/api/index.ts";
import { checkedWords, fetchExplain, fetchTimeline, fetchViewer, inspect } from "../src/data.ts";
import { clientOf, inspectorWorkspace, PORT } from "./workspace.ts";

const ids = (n: number[]) => n.map((k) => `01940000-0000-7000-8000-${String(k).padStart(12, "0")}`);

describe("the inspector's calls on the fixture workspace", () => {
  it("takes the default viewer from GET /viewer", async () => {
    const { client, viewer } = await inspectorWorkspace();
    expect(await fetchViewer(client)).toEqual(viewer);
  });

  it("reads the lanes through the plane: the read leaves its event in the viewer's timeline", async () => {
    const { client, viewer, workspace } = await inspectorWorkspace();
    const before = workspace.plane.events().length;
    const view = await inspect(client, viewer);
    const after = workspace.plane.events();
    expect(after).toHaveLength(before + 1);
    const lanesRead = after.at(-1);
    expect(lanesRead).toMatchObject({ op: "read", actor: viewer.id });
    expect(view.read.event.id).toBe(lanesRead?.id);
    expect(view.events.map((e) => e.id)).toContain(lanesRead?.id);
  });

  // Card GV59d3: the Workspace's button.
  it("asks for a full check of the store only when told, and says what it found to its owner alone", async () => {
    const { client, viewer } = await inspectorWorkspace();
    const asked: unknown[] = [];
    const seen = {
      ...client,
      POST: (path: string, init: { body: unknown }) => {
        if (path === "/api/v1/read") asked.push(init.body);
        return (client.POST as (p: string, i: unknown) => unknown)(path, init);
      },
    } as typeof client;
    await inspect(seen, viewer);
    const { read } = await inspect(seen, viewer, true);
    expect(asked).toEqual([{ actor: viewer }, { actor: viewer, full_check: true }]);
    expect(checkedWords(read)).toMatch(/^The server read every file of its store/);
    const adoption = {
      listed: 4,
      allowed: 1,
      denied: 0,
      retired: 2,
      refused: 0,
      refusals: [],
      refusals_more: 0,
    };
    const own = { sync: { adoption } } as unknown as typeof read;
    expect(checkedWords(own)).toBe(
      "Every file of the store was read, 4 memories: 1 changed and taken in, 0 refused by policy, 2 gone and retired.",
    );
    // What an earlier pass refused is named too, and is not "nothing" (card GV54, item 20).
    const refusals = ["a.md", "b.md", "c.md", "d.md"].map((key) => ({
      key,
      policy_id: "x/secret",
    }));
    const standing = (n: number) =>
      checkedWords({
        sync: {
          adoption: {
            ...{ listed: 9, allowed: 0, denied: 0, retired: 0, refused: n },
            refusals: refusals.slice(0, n),
          },
        },
      } as unknown as typeof read);
    expect(standing(1)).toBe(
      "Every file of the store was read, 9 memories: nothing had changed; 1 was refused when last judged, and is judged again once changed: a.md (x/secret).",
    );
    expect(standing(4)).toContain("4 were refused when last judged, and are judged again once");
    expect(standing(4)).toMatch(/c\.md \(x\/secret\) and 1 more\.$/);
  });

  it("puts in the lanes exactly what the viewer may read, by scope", async () => {
    const { client, viewer } = await inspectorWorkspace();
    const { lanes } = await inspect(client, viewer);
    expect(lanes.map((l) => [l.scope, l.items.map((i) => i.id).sort()])).toEqual([
      ["person:dana", ids([1, 9, 13])],
      ["team:core", ids([2, 6])],
    ]);
    // Out of the window, past their ttl, candidates, another person's, and the denied write.
    const shown = new Set(lanes.flatMap((l) => l.items.map((i) => i.id)));
    for (const hidden of ids([3, 4, 5, 7, 8, 10, 11, 12])) expect(shown.has(hidden)).toBe(false);
  });

  it("shows the timeline core's visibleEvents gives the viewer, and no more", async () => {
    const { client, viewer, workspace, timelineOf } = await inspectorWorkspace();
    const events = await fetchTimeline(client, viewer);
    const expected = timelineOf(viewer);
    expect(events).toEqual(expected);
    expect(events.length).toBeLessThan(workspace.plane.events().length);
    expect(events.length).toBe(13);
  });

  it("explains the viewer's own read with the filtered count its event records", async () => {
    const { client, viewer, reads } = await inspectorWorkspace();
    const read = reads.get("dana");
    if (!read) throw new Error("no read by dana");
    const view = await fetchExplain(client, viewer, read.event);
    if (view.kind !== "own") throw new Error(view.kind);
    expect(view.counts).toEqual(readCounts(read.event));
    expect(view.counts?.filtered).toBe(read.filtered);
    expect(view.counts).toMatchObject({
      filtered: 6,
      outside_validity: 3,
      not_active: 2,
      expired: 1,
    });
    expect(view.rows.map((r) => r.itemId)).toEqual(read.explanations.map((e) => e.item_id));
  });

  // Card GV31's third fix pass: under the option the counts are answered
  // null, and the inspector asks GET /viewer why, so it never says a read
  // predates the counted format when the server withholds its counts.
  it("under --noninterference says the counts are not answered, from the server's own signal", async () => {
    const { workspace, viewer, reads } = await inspectorWorkspace();
    const read = reads.get("dana");
    if (!read) throw new Error("no read by dana");
    const shaped = workspaceOf(workspace.deps, { viewer, responses: { noninterference: true } });
    const client = clientOf(createApp(shaped, { port: PORT, now: () => read.event.ts }));
    const signal = await client.GET("/api/v1/viewer");
    expect(signal.data?.noninterference).toBe(true);
    const view = await fetchExplain(client, viewer, read.event);
    if (view.kind !== "own") throw new Error(view.kind);
    expect(view.counts).toBeNull();
    expect(view.countsNote).toBe(COUNTS_NOT_ANSWERED);
    // Without the option the signal is absent and the counts are shown.
    const plain = clientOf(createApp(workspace, { port: PORT, now: () => read.event.ts }));
    expect((await plain.GET("/api/v1/viewer")).data).not.toHaveProperty("noninterference");
    const counted = await fetchExplain(plain, viewer, read.event);
    if (counted.kind !== "own") throw new Error(counted.kind);
    expect(counted.countsNote).toBeNull();
  });

  // GV18's second review: a read a rollup moved out of the log is explained
  // as rolled up, naming its rollup, never as a reason that predates the
  // counted format.
  it("a rolled-up read names the rollup that holds its rows, through the real route", async () => {
    const { client, viewer, workspace } = await inspectorWorkspace();
    keepChain(workspace.deps.db, seededKeeper(18));
    // The lanes' read, as the inspector makes it, then rolled up.
    const { read } = await inspect(client, viewer);
    const cut = rollupReads(workspace.deps.db, {
      at: read.event.ts,
      signer: fixedSigner(),
      write: () => undefined,
    });
    expect(cut.n, JSON.stringify(cut)).toBe(1);
    const view = await fetchExplain(client, viewer, read.event);
    if (view.kind !== "own") throw new Error(view.kind);
    expect(view.rows).toEqual([]);
    expect(view.counts).toBeNull();
    const rolled = { rollup: 1, file: String(cut.file), sha256: String(cut.sha256) };
    expect(view.rolledUp).toEqual(rolled);
    expect(view.countsNote).toBe(rolledUpLine(rolled));
    expect(view.countsNote).not.toContain("predates");
  });

  it("does not explain another actor's read: its event and the line only", async () => {
    const { client, reads, workspace } = await inspectorWorkspace();
    const sams = reads.get("sam");
    if (!sams) throw new Error("no read by sam");
    const dana = (await fetchViewer(client)) as Actor;
    const before = workspace.plane.events().length;
    const view = await fetchExplain(client, dana, sams.event);
    expect(view).toMatchObject({ kind: "other", reader: "person:sam" });
    expect(workspace.plane.events()).toHaveLength(before);
  });

  it("shows the server's refusal as the same line when the viewer claims another's read", async () => {
    const { client, reads } = await inspectorWorkspace();
    const sams = reads.get("sam");
    if (!sams) throw new Error("no read by sam");
    // The event says dana made it, the log says sam: the plane refuses, 404 as for an unknown read (card RD2).
    const forged = { ...sams.event, actor: "person:dana" };
    const dana = (await fetchViewer(client)) as Actor;
    expect((await fetchExplain(client, dana, forged)).kind).toBe("other");
  });
});

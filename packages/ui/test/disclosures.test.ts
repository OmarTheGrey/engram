// Who was told what (card TW14) below the browser: on the twin fixture
// workspace (fixtures/workspaces/twin, under the twin profile) through the
// generated client in process. Sam read Dana's notes at 10:00 and was given
// the one she granted him; her record shows that read with who, how
// verified, when, the item as it stood and the grant, and the lanes put it
// in sam's lane. Sam's own record holds nothing of hers, Lee's neither; one
// item's record answers alike for an item that is not Dana's and one never
// held; and viewing the record appends nothing.
import { disclosureLanes } from "@engram/view";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Actor } from "../src/api/index.ts";
import { ToldTimeline } from "../src/Disclosures.tsx";
import { fetchDisclosures } from "../src/data.ts";
import { twinWorkspace } from "./workspace.ts";

const GRANTED = "01970000-0000-7000-8000-000000000002";

describe("who was told what, through the inspector's call", () => {
  it("shows dana sam's read of the note she granted him, in sam's lane", async () => {
    const { client, viewer, workspace } = await twinWorkspace();
    const before = workspace.plane.events().length;
    const record = await fetchDisclosures(client, viewer);
    expect(record.answered).toBe(true);
    expect(record.owner).toBe("person:dana");
    expect(record.entries.map((e) => [e.kind, e.reader, e.at])).toEqual([
      ["read", "person:sam", "2026-11-18T10:00:00.000Z"],
    ]);
    const [item] = record.entries[0]?.items ?? [];
    expect(item).toMatchObject({
      item_id: GRANTED,
      content: "Dana prefers written standups.",
      admitted_by: "grant",
      grant: { to: "person:sam", expires: "2026-12-31T00:00:00.000Z" },
    });
    expect(record.entries[0]?.verified.status).toBe("unattested");
    // Her private note, her role note and her agent's guess were told no one.
    expect(JSON.stringify(record)).not.toContain("Mira");
    expect(JSON.stringify(record)).not.toContain("sounded tired");
    const lanes = disclosureLanes(record);
    expect(lanes.map((l) => [l.reader, l.reads, l.told.map((t) => t.item.item_id)])).toEqual([
      ["person:sam", 1, [GRANTED]],
    ]);
    expect(workspace.plane.events()).toHaveLength(before);
  });

  it("shows sam and lee nothing of dana's, and one item's record alike for a hidden id and a never-held one", async () => {
    const { client, workload } = await twinWorkspace();
    for (const name of ["sam", "lee"]) {
      const actor = workload.actors[name] as Actor;
      const record = await fetchDisclosures(client, actor);
      expect(record.entries, name).toEqual([]);
      const hidden = JSON.stringify(await fetchDisclosures(client, actor, GRANTED)).replaceAll(
        GRANTED,
        "<id>",
      );
      const never = "01970000-0000-7000-8000-000000000777";
      const none = JSON.stringify(await fetchDisclosures(client, actor, never)).replaceAll(
        never,
        "<id>",
      );
      expect(hidden, name).toBe(none);
    }
  });
});

// Card TW17: a twin's answer in the inspector. Sam asks Dana's twin, Dana's
// agent answers in prose carrying markup, and her record lists the answer
// after the ask; the row renders its text as text, escaped, never as markup
// (the backlog's row "Rendered twin prose is not HTML-escaped").
describe("a twin's answer in the record (card TW17)", () => {
  it("lists the answer after its ask, and renders its prose escaped", async () => {
    const { client, viewer, workload } = await twinWorkspace();
    const sam = workload.actors.sam as Actor;
    const asked = await client.POST("/api/v1/twin/ask", {
      body: { actor: sam, person: "person:dana", question: "How does Dana like standups?" },
    });
    const readId = asked.data?.evidence.read_id as string;
    expect(asked.data?.answer.label).toBe(
      "An AI twin of dana gathered this from what dana shared with you. dana has not reviewed it.",
    );
    const answered = await client.POST("/api/v1/twin/answer", {
      body: {
        actor: { ...viewer, source: "model" },
        read_id: readId,
        reply: {
          answer: `Dana's twin: <script>alert(1)</script> Dana prefers written standups [${GRANTED}]. So she skips calls.`,
        },
        model: "scripted/scripted-1",
      },
    });
    expect(answered.data?.outcome).toBe("answered");
    const record = await fetchDisclosures(client, viewer);
    expect(record.entries.map((e) => [e.kind, e.reader])).toEqual([
      ["read", "person:sam"],
      ["ask", "person:sam"],
      ["answer", "person:sam"],
    ]);
    const lanes = disclosureLanes(record);
    expect(lanes[0]?.answers).toBe(1);
    const html = renderToStaticMarkup(createElement(ToldTimeline, { entries: record.entries }));
    expect(html).toContain('data-testid="told-said"');
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("An AI twin of dana wrote this from what dana shared with you.");
    // Card TW17's review: an inference is highlighted; the evidence (the cited item) sits beside it.
    expect(html).toContain('class="told-inference"');
    expect(html).toContain("Dana prefers written standups.");
  });
});

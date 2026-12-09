// Card TW43 below the browser: the inspector's calls for Ask a twin, on the
// twin fixture workspace's ask workload (fixtures/workspaces/twin/ask.json,
// under the twin profile with an approval route for person scopes added at
// test time) through the generated client in process. Sam asks Dana's twin
// and is given what she shared with him, labelled by card TW15's functions
// (the inspector's twinLabelling, @engram/tag); a question about what she
// kept and one about a person no one holds get the same refusal; from the
// refusal Sam asks Dana herself, and his questions list it waiting.
import { twinAskView } from "@engram/view";
import { describe, expect, it } from "vitest";
import { twinLabel } from "../../tag/src/index.ts";
import type { Actor } from "../src/api/index.ts";
import { askPerson, fetchAsks, fetchTwinAsk } from "../src/data.ts";
import { twinLabelling } from "../src/twin-label.ts";
import { twinAskWorkspace } from "./workspace.ts";

const STANDUPS = "01970000-0000-7000-8000-000000000002";
const MARKUP = "01970000-0000-7000-8000-000000000043";

describe("ask a twin, through the inspector's calls", () => {
  it("gives sam what dana shared with him, under card TW15's label", async () => {
    const { client, workload } = await twinAskWorkspace();
    const sam = workload.actors.sam as Actor;
    const answer = await fetchTwinAsk(client, sam, "person:dana", "written standups");
    const v = twinAskView(answer, twinLabelling, "written standups");
    expect(v.outcome).toBe("evidence");
    expect(v.label).toBe(twinLabel("evidence", "dana"));
    expect(v.rows.map((r) => r.itemId).sort()).toEqual([STANDUPS, MARKUP].sort());
    expect(v.rows.find((r) => r.itemId === STANDUPS)?.admitted).toBe(
      "by person:dana's grant to person:sam until 2026-12-31T00:00:00.000Z",
    );
    expect(JSON.stringify(v)).not.toContain("Mira");
  });

  it("refuses alike what dana kept and a person no one holds", async () => {
    const { client, workload } = await twinAskWorkspace();
    const sam = workload.actors.sam as Actor;
    const kept = twinAskView(
      await fetchTwinAsk(client, sam, "person:dana", "When does Mira visit?"),
      twinLabelling,
      "When does Mira visit?",
    );
    const nobody = twinAskView(
      await fetchTwinAsk(client, sam, "person:nobody", "When does Mira visit?"),
      twinLabelling,
      "When does Mira visit?",
    );
    const neutral = (v: unknown, person: string, name: string, read: string) =>
      JSON.stringify(v)
        .replaceAll(person, "<person>")
        .replaceAll(name, "<name>")
        .replaceAll(read, "<read>");
    expect(kept.outcome).toBe("refused");
    expect(neutral(kept, "person:dana", "dana", kept.readId)).toBe(
      neutral(nobody, "person:nobody", "nobody", nobody.readId),
    );
  });

  it("sends a refused question to the person, and lists it among sam's questions", async () => {
    const { client, workload } = await twinAskWorkspace();
    const sam = workload.actors.sam as Actor;
    const sent = await askPerson(client, sam, "person:dana", "When does Mira visit?");
    expect(sent.decision).toBe("allow");
    expect(sent.ask_id).not.toBeNull();
    const asks = await fetchAsks(client, sam);
    expect(asks.asks.map((a) => [a.person, a.state])).toEqual([["person:dana", "pending"]]);
  });
});

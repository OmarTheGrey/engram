// Card TW10 below the browser: the twin profile screen's calls (data.ts) on
// the profile fixture (fixtures/workspaces/twin/profile.json, under the twin
// profile) through the generated client in process. The screen's reads append
// no event but the profile's own read; each act is one call the plane decides,
// with one decision event of its rule (a keyed write also ends the slot's old
// fact by its own event); a grantee's act is refused by the plane with its
// rule; and @engram/view's twinScreen shows what each answered.
import { askedLines, retiredVersion, twinLines, twinScreen } from "@engram/view";
import { describe, expect, it } from "vitest";
import type { Actor } from "../src/api/index.ts";
import {
  confirmGuess,
  correctFact,
  fetchItem,
  fetchProfile,
  fetchWhoCanRead,
  fetchWithholds,
  releaseWithhold,
  withholdItem,
  writeItem,
} from "../src/data.ts";
import { twinProfileWorkspace } from "./workspace.ts";

const id = (k: number) => `01970000-0000-7000-8000-${String(k).padStart(12, "0")}`;
const [DOMAINS, WORKS_WITH, MEETINGS, CURRENT, REGISTER] = [22, 23, 24, 25, 26].map(id) as [
  string,
  string,
  string,
  string,
  string,
];

/** The screen as the page draws it: the profile, who can read each line, what is held back. */
async function screenOf(
  client: Awaited<ReturnType<typeof twinProfileWorkspace>>["client"],
  viewer: Actor,
) {
  const answer = await fetchProfile(client, viewer, "person:dana");
  const readers = new Map(
    await Promise.all(
      askedLines(twinScreen(answer)).map(
        async (l) => [l.itemId, await fetchWhoCanRead(client, viewer, l.itemId)] as const,
      ),
    ),
  );
  const withholds = viewer.id === "person:dana" ? await fetchWithholds(client, viewer) : null;
  return twinScreen(answer, { readers, withholds });
}

describe("the twin profile screen's calls (card TW10)", () => {
  it("read: one read event for the profile, none for who can read each line or what is held back", async () => {
    const { client, viewer, workspace } = await twinProfileWorkspace();
    const before = workspace.plane.events().length;
    const v = await screenOf(client, viewer);
    const added = workspace.plane.events().slice(before);
    expect(added.map((e) => [e.op, e.actor])).toEqual([["read", "person:dana"]]);
    expect(v.counts).toBe("8 lines: 5 confirmed, 2 guessed, 1 note; 0 waiting for you");
    expect(v.audience).toEqual([{ who: "person:sam", lines: 2 }]);
    const domains = twinLines(v).find((l) => l.itemId === DOMAINS);
    expect(domains?.readers?.summary).toBe(
      "you, person:sam (grant until 2026-12-31T00:00:00.000Z)",
    );
    expect(domains?.source).toBe("your own words");
  });

  it("each act is one call the plane decides, and the screen read again shows the new state", async () => {
    const { client, viewer, workspace } = await twinProfileWorkspace();
    const since = () => workspace.plane.events().length;
    const decided = (from: number) =>
      workspace.plane
        .events()
        .slice(from)
        .filter((e) => e.op !== "read")
        .map((e) => [e.op, e.decision, e.actor, e.item_id]);

    // Correct: the keyed write, then the slot's old fact closed by its own write.
    let from = since();
    const corrected = await correctFact(client, viewer, {
      facet: "preferences",
      key: "meetings",
      value: "afternoons",
    });
    expect(corrected.outcome).toBe("superseded");
    const made = corrected.item?.id as string;
    expect(decided(from)).toEqual([
      ["write", "allow", "person:dana", made],
      ["write", "allow", "person:dana", MEETINGS],
    ]);

    // Retire: the item read by its id, then its next version written retired.
    from = since();
    const item = await fetchItem(client, viewer, CURRENT);
    expect(item?.version).toBe(1);
    const retired = await writeItem(
      client,
      viewer,
      retiredVersion(item as NonNullable<typeof item>),
    );
    expect(retired.item).toMatchObject({ status: "retired", version: 2 });
    expect(decided(from)).toEqual([["write", "allow", "person:dana", CURRENT]]);

    // Confirm: the statement written and the guess retired, the person's own act.
    from = since();
    const confirmed = await confirmGuess(client, viewer, REGISTER);
    expect(confirmed.decision).toBe("allow");
    expect(decided(from).map((e) => e[3])).toEqual([confirmed.item?.id, REGISTER]);

    // Withhold, and release: one gate event each, naming no item.
    from = since();
    const withheld = await withholdItem(client, viewer, WORKS_WITH);
    expect(decided(from)).toEqual([["gate", "allow", "person:dana", null]]);

    const v = await screenOf(client, viewer);
    const ids = twinLines(v).map((l) => l.itemId);
    expect(ids).toContain(made);
    expect(ids).toContain(confirmed.item?.id);
    expect(ids).not.toContain(MEETINGS);
    expect(ids).not.toContain(CURRENT);
    expect(ids).not.toContain(REGISTER);
    const works = twinLines(v).find((l) => l.itemId === WORKS_WITH);
    expect(works?.withheld.map((w) => w.id)).toEqual([withheld.withhold?.id]);
    expect(works?.readers?.closed?.policyId).toBe("engram/withhold/set");
    expect(works?.acts).toEqual(["correct", "retire", "release"]);
    expect(v.audience).toEqual([{ who: "person:sam", lines: 1 }]);

    from = since();
    const released = await releaseWithhold(client, viewer, withheld.withhold?.id as string);
    expect(released.decision).toBe("allow");
    expect(decided(from)).toEqual([["gate", "allow", "person:dana", null]]);
    expect((await screenOf(client, viewer)).audience).toEqual([{ who: "person:sam", lines: 2 }]);
  });

  it("shows a grantee only what was granted, and the plane refuses the grantee's acts with their rules", async () => {
    const { client, workspace, workload } = await twinProfileWorkspace();
    const sam = workload.actors.sam as Actor;
    const v = await screenOf(client, sam);
    expect(
      twinLines(v)
        .map((l) => l.itemId)
        .sort(),
    ).toEqual([DOMAINS, WORKS_WITH].sort());
    expect(twinLines(v).every((l) => l.acts.length === 0)).toBe(true);
    expect(v.waiting).toEqual([]);
    // Were sam to send the acts anyway, the plane decides each, one deny event apiece.
    const before = workspace.plane.events().length;
    const withhold = await withholdItem(client, sam, DOMAINS);
    expect(withhold.event).toMatchObject({
      decision: "deny",
      policy_id: "engram/withhold/unknown",
    });
    const confirm = await confirmGuess(client, sam, REGISTER);
    expect(confirm.decision).toBe("deny");
    const item = await fetchItem(client, sam, DOMAINS);
    const retire = await writeItem(client, sam, retiredVersion(item as NonNullable<typeof item>));
    expect(retire.event.decision).toBe("deny");
    expect(
      workspace.plane
        .events()
        .slice(before)
        .filter((e) => e.op !== "read")
        .map((e) => e.decision),
    ).toEqual(["deny", "deny", "deny"]);
  });
});

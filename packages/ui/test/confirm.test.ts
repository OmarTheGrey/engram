// Card TW8 below the browser: on the twin fixture workspace (under the twin
// profile) through the generated client in process, the inspector's
// "Confirm as mine" call. The viewer's agent writes a guess (source model);
// the viewer's confirmation, POST /twin/confirm as the viewer, writes the
// statement as theirs with no lineage and retires the guess; the profile
// then lists the statement confirmed, naming the guess, and no guess; a
// second confirmation of the retired guess is refused by the plane.
import { describe, expect, it } from "vitest";
import { confirmGuess, fetchProfile } from "../src/data.ts";
import { twinWorkspace } from "./workspace.ts";

describe("the inspector's confirmation of a guess (card TW8)", () => {
  it("confirms the viewer's own guess, which the profile then shows confirmed and naming the guess", async () => {
    const { client, viewer } = await twinWorkspace();
    const { data } = await client.POST("/api/v1/twin/facts", {
      body: {
        actor: { ...viewer, source: "model" },
        fact: { facet: "preferences", key: "updates", value: "written, weekly" },
      },
    });
    const guess = data?.item?.id as string;
    expect(data?.item?.provenance.kind).toBe("model");
    const before = await fetchProfile(client, viewer, viewer.id);
    expect(before.profile.facets.preferences.guessed.map((e) => e.item_id)).toContain(guess);

    const c = await confirmGuess(client, viewer, guess);
    expect(c.outcome, c.message).toBe("confirmed");
    expect(c.item?.provenance.kind).toBe("user");
    expect(c.item?.lineage).toEqual([]);
    expect(c.link).toMatchObject({ proposal_id: guess, person: viewer.id, delegated: false });

    const after = await fetchProfile(client, viewer, viewer.id);
    const p = after.profile.facets.preferences;
    expect(p.guessed.map((e) => e.item_id)).not.toContain(guess);
    expect(p.confirmed.find((e) => e.item_id === c.item?.id)?.confirms).toEqual([guess]);

    const again = await confirmGuess(client, viewer, guess);
    expect(again.outcome).toBe("denied");
    expect(again.event?.policy_id).toBe("engram/confirm/already");
  });
});

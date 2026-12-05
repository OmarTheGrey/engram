// What is not recorded (card TW40) below the browser: on the twin fixture
// workspace (under the twin profile) through the generated client in
// process, the viewer declares an opt-out, which the list shows and a
// covered write then meets; the viewer withdraws it; another person's list
// answers nothing. And the page's two pure parts: an opt-out in words, and
// the declaration its form's fields make (an Incognito length sent for the
// plane to make the window from its own clock; card TW40's review, F8). An
// agent's declaration is marked as the agent's and is a notice until the
// person marks it seen (F6).
import { describe, expect, it } from "vitest";
import type { Actor } from "../src/api/index.ts";
import { draftDeclaration, optOutText } from "../src/Consent.tsx";
import { declareConsent, fetchConsent, seeConsent, withdrawConsent } from "../src/data.ts";
import { twinWorkspace } from "./workspace.ts";

const EMPTY = { every: false, topic: "", source: "", minutes: 0, until: "", except: "" };

describe("what is not recorded, through the inspector's calls", () => {
  it("declares, lists, refuses a covered write, and withdraws, each decided by the plane", async () => {
    const { client, viewer, workload, workspace } = await twinWorkspace();
    expect((await fetchConsent(client, viewer)).declared).toEqual([]);
    const before = workspace.plane.events().length;
    const declared = await declareConsent(client, viewer, { topic: "salary" });
    expect(declared.event).toMatchObject({
      op: "gate",
      decision: "allow",
      policy_id: "engram/consent/declare",
    });
    const list = await fetchConsent(client, viewer);
    expect(list.declared.map((o) => [o.topic, o.active])).toEqual([["salary", true]]);
    expect(optOutText(list.declared[0] as never)).toBe('topic "salary"');

    const { data } = await client.POST("/api/v1/items/check", {
      body: {
        actor: { ...viewer, source: "user" },
        item: {
          id: "01970000-0000-7000-8000-00000000f001",
          class: "semantic",
          scope: viewer.id,
          owner: viewer.id,
          content: "My salary review is in March.",
          provenance: {
            kind: "user",
            ref: "ui",
            hash: `sha256:${"0".repeat(64)}`,
            actor: viewer.id,
          },
          confidence: 0.9,
          valid_from: "2026-11-01T00:00:00.000Z",
          valid_to: null,
          ttl: null,
          grants: [],
          version: 1,
          lineage: [],
          status: "active",
          store_ref: null,
          schema_version: 1,
        },
      },
    });
    expect(data).toMatchObject({ decision: "deny", policy_id: "engram/write/consent" });

    const sam = workload.actors.sam as Actor;
    const theirs = await fetchConsent(client, { ...sam });
    expect(theirs.declared).toEqual([]);
    const notTheirs = await withdrawConsent(client, sam, declared.opt_out?.id as string);
    expect(notTheirs.event).toMatchObject({
      decision: "deny",
      policy_id: "engram/consent/unknown",
    });

    const withdrawn = await withdrawConsent(client, viewer, declared.opt_out?.id as string);
    expect(withdrawn.decision).toBe("allow");
    expect((await fetchConsent(client, viewer)).declared).toEqual([]);
    expect(workspace.plane.events().length - before).toBe(3);
  });
});

describe("the consent page's parts", () => {
  it("writes an opt-out in words, with its topic, source, window and carve-outs", () => {
    expect(optOutText({ scope: "person:dana" })).toBe("every write");
    expect(optOutText({ scope: "person:dana", until: "2026-12-06T00:00:00.000Z" })).toBe(
      "every write, from the beginning until 2026-12-06T00:00:00.000Z",
    );
    expect(
      optOutText({
        scope: "person:dana",
        topic: "health",
        source: "model",
        until: "2026-12-06T00:00:00.000Z",
        except_topics: ["calendar"],
      }),
    ).toBe(
      'topic "health", source model, from the beginning until 2026-12-06T00:00:00.000Z, except "calendar"',
    );
  });

  it("makes the declaration from the form: absent fields left out, an Incognito length sent as seconds, Every write", () => {
    expect(draftDeclaration(EMPTY)).toBeNull();
    expect(draftDeclaration({ ...EMPTY, topic: " salary ", except: "pay, ,bonus" })).toEqual({
      opt_out: { topic: "salary", except_topics: ["pay", "bonus"] },
    });
    // No window from this browser's clock: the plane makes it (F8).
    expect(draftDeclaration({ ...EMPTY, minutes: 120, until: "2027-01-01T00:00" })).toEqual({
      opt_out: {},
      for_seconds: 7200,
    });
    expect(draftDeclaration({ ...EMPTY, source: "model" })).toEqual({
      opt_out: { source: "model" },
    });
    expect(draftDeclaration({ ...EMPTY, every: true, topic: "ignored" })).toEqual({ opt_out: {} });
  });

  it("an Incognito length declared through the inspector's call becomes a window of the plane's clock", async () => {
    const { client, viewer } = await twinWorkspace();
    const d = await declareConsent(client, viewer, {}, 7200);
    expect(d.decision, d.event.reason).toBe("allow");
    const o = d.opt_out as { since: string; until: string; agent: boolean };
    expect(Date.parse(o.until) - Date.parse(o.since)).toBe(7_200_000);
    expect(o.agent).toBe(false);
    const list = await fetchConsent(client, viewer);
    expect(list.notices).toBe(0);
    // Marking one's own declaration seen is allowed and changes nothing shown.
    const seen = await seeConsent(client, viewer, (d.opt_out as { id: string }).id);
    expect(seen.event.policy_id).toBe("engram/consent/seen");
  });
});

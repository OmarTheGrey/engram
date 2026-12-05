// What is not recorded (card TW40) below the browser: on the twin fixture
// workspace (under the twin profile) through the generated client in
// process, the viewer declares an opt-out, which the list shows and a
// covered write then meets; the viewer withdraws it; another person's list
// answers nothing. And the page's two pure parts: an opt-out in words, and
// the declaration its form's fields make (Incognito from now for a length).
import { describe, expect, it } from "vitest";
import type { Actor } from "../src/api/index.ts";
import { draftOptOut, optOutText } from "../src/Consent.tsx";
import { declareConsent, fetchConsent, withdrawConsent } from "../src/data.ts";
import { twinWorkspace } from "./workspace.ts";

const EMPTY = { topic: "", source: "", minutes: 0, until: "", except: "" };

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

  it("makes the declaration from the form: absent fields left out, Incognito from now for its length", () => {
    const now = new Date("2026-12-05T10:00:00.000Z");
    expect(draftOptOut(EMPTY, now)).toEqual({});
    expect(draftOptOut({ ...EMPTY, topic: " salary ", except: "pay, ,bonus" }, now)).toEqual({
      topic: "salary",
      except_topics: ["pay", "bonus"],
    });
    expect(draftOptOut({ ...EMPTY, minutes: 120, until: "2027-01-01T00:00" }, now)).toEqual({
      since: "2026-12-05T10:00:00.000Z",
      until: "2026-12-05T12:00:00.000Z",
    });
    expect(draftOptOut({ ...EMPTY, source: "model" }, now)).toEqual({ source: "model" });
  });
});

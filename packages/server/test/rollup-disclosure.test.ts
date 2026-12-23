// Card GV18's third review, as a GV31 disclosure case: a rolled-up read over
// the served app. Two chained logs agree on everything dana may read and
// differ in how many items lee holds beyond her reach (a held write in one is
// a denied one in the other, so every seq agrees). Dana writes, reads and the
// operator rolls the read up. Before the fix the timeline showed dana the
// stub's chain leaf, which hashes her read's stored reason, out-of-reach
// count included, so POST /events differed between the logs at
// events[].reason, a field the declared list does not cover, and the count
// was recoverable from it. Now POST /events answers alike, and POST /explain
// differs only in rolled_up.sha256, declared kept with its constraint.
import { createFakeAdapter } from "@engram/adapters";
import {
  type Actor,
  createPlane,
  keepChain,
  loadPreset,
  type MemoryItem,
  migrate,
  rollupReads,
} from "@engram/core";
import { describe, expect, test } from "vitest";
import { type Backend, forEachBackend } from "../../core/test/db/backends.ts";
import { ed25519Check, fixedSigner, seededKeeper } from "../../core/test/helpers/chain.ts";
import { createApp } from "../src/app.ts";
import { DISCLOSURE } from "../src/disclosure.ts";
import { workspaceOf } from "../src/workspace.ts";
import { type Answer, answerDiffs, type Diff, declaredFor } from "./noninterference-kit.ts";

const WRITTEN = "2026-12-01T00:00:00.000Z";
const NOW = "2026-12-02T00:00:00.000Z";

const dana: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana"],
  source: "user",
};
const lee: Actor = {
  id: "person:lee",
  level: "person",
  memberships: ["person:lee"],
  source: "user",
};

function note(k: number, scope: string, owner: string, content: string): MemoryItem {
  return {
    id: `01930018-0000-7000-8000-${String(k).padStart(12, "0")}`,
    class: "semantic",
    scope,
    owner,
    content,
    provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: owner },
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
  } as MemoryItem;
}

/** One log served: lee's seven writes, `held` of them landing; dana's write and read; a rollup. */
async function served(backend: Backend, held: number, option: boolean) {
  const db = backend.open();
  migrate(db);
  keepChain(db, seededKeeper(18));
  let n = 0;
  const deps = {
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => `01930018-0000-7000-8000-9${String(++n).padStart(11, "0")}`,
  };
  const plane = createPlane(deps);
  for (let i = 1; i <= 7; i++) {
    const scope = i <= held ? "person:lee" : "person:zed";
    const w = await plane.write(lee, note(i, scope, lee.id, `alpha secret ${i}`), WRITTEN);
    expect(w.event.decision, w.event.reason).toBe(i <= held ? "allow" : "deny");
  }
  await plane.write(dana, note(50, "person:dana", dana.id, "alpha mine"), WRITTEN);
  const read = await plane.read(dana, { text: "alpha", at: WRITTEN });
  const cut = rollupReads(db, {
    at: WRITTEN,
    signer: fixedSigner(),
    verify: ed25519Check,
    write: () => undefined,
  });
  expect(cut.n).toBe(1);
  const app = createApp(workspaceOf(deps, option ? { responses: { noninterference: true } } : {}), {
    port: 7313,
    now: () => NOW,
  });
  const call = async (path: string, body: unknown): Promise<Answer> => {
    const r = await app.fetch(
      new Request(`http://127.0.0.1:7313/api/v1${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    const headers: Record<string, string> = {};
    r.headers.forEach((v, k) => {
      headers[k] = v;
    });
    return { status: r.status, headers, text: await r.text() } as Answer;
  };
  const events = await call("/events", { actor: dana });
  const explain = await call(`/explain/${read.event.id}`, { actor: dana });
  db.close();
  return { events, explain, policy: deps.policy.id, readId: read.event.id };
}

describe("GV31: a rolled-up read over the served app (GV18's third review)", () => {
  forEachBackend((backend: Backend) => {
    for (const option of [false, true])
      test(`${option ? "under" : "without"} the option: the timeline answers alike, and explain differs only where declared`, async () => {
        const three = await served(backend, 3, option);
        const seven = await served(backend, 7, option);
        const context = { req: { actor: dana }, now: NOW, policy: three.policy };
        const diffs: Diff[] = [
          ...answerDiffs("events", 0, undefined, three.events, seven.events, context),
          ...answerDiffs("explain", 1, undefined, three.explain, seven.explain, context),
        ];
        // The timeline: no difference at all, so nothing to declare.
        expect(diffs.filter((d) => d.route === "events")).toEqual([]);
        // The read's event as dana is shown it names no rollup and no digest.
        const shown = (
          JSON.parse(three.events.text) as { events: { id: string; reason: string }[] }
        ).events.find((e) => e.id === three.readId);
        expect(shown?.reason).toBe(
          "rolled up; its reason and explanations are in a rollup file, which the operator finds by the read's seq",
        );
        expect(JSON.stringify(shown)).not.toMatch(/[0-9a-f]{64}/);
        // Explain: the rollup file's sha256 alone, a declared kept field.
        const undeclared = diffs.filter((d) => declaredFor(d, option) === undefined);
        expect(
          undeclared.map(
            (d) => `${d.route} ${d.path}: ${JSON.stringify(d.l1)} | ${JSON.stringify(d.l2)}`,
          ),
        ).toEqual([]);
        expect(diffs.map((d) => `${d.route} ${d.path}`)).toEqual(["explain rolled_up.sha256"]);
        expect(declaredFor(diffs[0] as Diff, option)?.under).toBe("kept");
        const rolled = (JSON.parse(three.explain.text) as { rolled_up?: { rollup?: number } })
          .rolled_up;
        // Under the option the number leaves the answer (the fourth review).
        expect(rolled?.rollup).toBe(option ? undefined : 1);
      });
  });

  test("the declared list keeps rolled_up.sha256 with a constraint, never whole", () => {
    const entry = DISCLOSURE.explain?.find((e) => e.field === "rolled_up.sha256");
    expect(entry?.under).toBe("kept");
    expect(entry?.constraint).toEqual({ kind: "match", pattern: "[0-9a-f]{64}" });
    expect(entry?.unexercised?.length ?? 0).toBeGreaterThan(20);
  });
});

// Card GV18's fourth review: the rollup number counted other actors' reads.
// A rollup that moves no read writes nothing, so the number a stub named told
// its reader how many earlier rollups held another actor's read. Both logs
// start with lee's write; then lee reads in one and makes a denied write in
// the other (every seq agrees), and the operator rolls up (rollup 1 in the
// first log, nothing in the second). Dana writes and reads, and the operator
// rolls up again. Before the fix dana's timeline named rollup 2 in one log and
// rollup 1 in the other, and explain differed at rolled_up.rollup and
// rolled_up.file, neither declared. Now the timeline answers alike in every
// mode, and explain's number and file are declared, removed under the option.
async function servedEarlier(backend: Backend, leeRead: boolean, option: boolean) {
  const db = backend.open();
  migrate(db);
  keepChain(db, seededKeeper(18));
  let n = 0;
  const deps = {
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => `01930018-0000-7000-8000-9${String(++n).padStart(11, "0")}`,
  };
  const plane = createPlane(deps);
  const cut = () =>
    rollupReads(db, {
      at: WRITTEN,
      signer: fixedSigner(),
      verify: ed25519Check,
      write: () => undefined,
    });
  const w = await plane.write(lee, note(1, "person:lee", lee.id, "beta note"), WRITTEN);
  expect(w.event.decision, w.event.reason).toBe("allow");
  if (leeRead) await plane.read(lee, { text: "beta", at: WRITTEN });
  else {
    const denied = await plane.write(lee, note(2, "person:zed", lee.id, "beta zed"), WRITTEN);
    expect(denied.event.decision).toBe("deny");
  }
  expect(cut().n).toBe(leeRead ? 1 : null);
  await plane.write(dana, note(50, "person:dana", dana.id, "alpha mine"), WRITTEN);
  const read = await plane.read(dana, { text: "alpha", at: WRITTEN });
  expect(cut().n).toBe(leeRead ? 2 : 1);
  const app = createApp(workspaceOf(deps, option ? { responses: { noninterference: true } } : {}), {
    port: 7313,
    now: () => NOW,
  });
  const call = async (path: string, body: unknown): Promise<Answer> => {
    const r = await app.fetch(
      new Request(`http://127.0.0.1:7313/api/v1${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    const headers: Record<string, string> = {};
    r.headers.forEach((v, k) => {
      headers[k] = v;
    });
    return { status: r.status, headers, text: await r.text() } as Answer;
  };
  const events = await call("/events", { actor: dana });
  const explain = await call(`/explain/${read.event.id}`, { actor: dana });
  db.close();
  return { events, explain, policy: deps.policy.id, readId: read.event.id };
}

describe("GV31: a rollup's number counts no other actor's read (GV18's fourth review)", () => {
  forEachBackend((backend: Backend) => {
    for (const option of [false, true])
      test(`${option ? "under" : "without"} the option: another actor's earlier rolled-up read moves only declared fields`, async () => {
        const read = await servedEarlier(backend, true, option);
        const none = await servedEarlier(backend, false, option);
        const context = { req: { actor: dana }, now: NOW, policy: read.policy };
        const diffs: Diff[] = [
          ...answerDiffs("events", 0, undefined, read.events, none.events, context),
          ...answerDiffs("explain", 1, undefined, read.explain, none.explain, context),
        ];
        const undeclared = diffs.filter((d) => declaredFor(d, option) === undefined);
        expect(
          undeclared.map(
            (d) => `${d.route} ${d.path}: ${JSON.stringify(d.l1)} | ${JSON.stringify(d.l2)}`,
          ),
        ).toEqual([]);
        // The timeline names no rollup number, in either mode.
        expect(diffs.filter((d) => d.route === "events")).toEqual([]);
        const shown = (
          JSON.parse(read.events.text) as { events: { id: string; reason: string }[] }
        ).events.find((e) => e.id === read.readId);
        expect(shown?.reason).toBe(
          "rolled up; its reason and explanations are in a rollup file, which the operator finds by the read's seq",
        );
        const rolled = (
          JSON.parse(read.explain.text) as { rolled_up?: { rollup?: number; file?: string } }
        ).rolled_up;
        if (option) {
          // Under the option explain answers the file's digest alone.
          expect(diffs.map((d) => `${d.route} ${d.path}`)).toEqual(["explain rolled_up.sha256"]);
          expect(Object.keys(rolled ?? {})).toEqual(["sha256"]);
        } else {
          expect(diffs.map((d) => `${d.route} ${d.path}`).sort()).toEqual([
            "explain rolled_up.file",
            "explain rolled_up.rollup",
            "explain rolled_up.sha256",
          ]);
          expect(rolled?.rollup).toBe(2);
        }
      });
  });

  test("the declared list removes rolled_up.rollup and rolled_up.file under the option", () => {
    for (const field of ["rolled_up.rollup", "rolled_up.file"]) {
      const entry = DISCLOSURE.explain?.find((e) => e.field === field);
      expect(entry?.under, field).toBe("removed");
      expect(entry?.reason.length ?? 0).toBeGreaterThan(40);
    }
  });
});

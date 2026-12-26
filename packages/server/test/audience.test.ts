// The audience over POST /guard (card GV34; ADR 0073 decisions 13 and 17):
// the request names who will see or hear the answer by actor ids, and the
// server resolves each id only from the credentials it holds (its key file's
// active keys and its subjects file), never from the request. An id it cannot
// resolve refuses the whole guard, 400, in the same words whichever id it
// was, with nothing decided or recorded. An id held with several memberships
// resolves to each, so every one must be able to read an item. The asker's
// own id changes nothing. With no credentials (in process, the waiver) the
// workspace's --audience-keys file is the directory, and without one every
// audience is refused. The app is called in process (app.fetch).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  exportedReason,
  GUARD_AUDIENCE_MAX,
  type MemoryEvent,
  type MemoryItem,
  readGuard,
} from "@engram/core";
import { describe, expect, it } from "vitest";
import { type AppAuth, createApp } from "../src/app.ts";
import { audienceDirectory, resolveAudience, UNRESOLVED_AUDIENCE } from "../src/auth.ts";
import { createKey, type HeldActor, openKeyStore, revokeKey } from "../src/keys.ts";
import { workspaceOf } from "../src/workspace.ts";
import { AGENT, attestedWorkspace, credentials, DANA, EVE, tempDir } from "./auth-helpers.ts";
import { BASE, itemFor, NOW, PORT } from "./helpers.ts";

const EXPIRES = "2026-12-29T12:00:00.000Z";
const asDana = { id: DANA.id, level: DANA.level, memberships: DANA.memberships };

/** dana's two notes: one in team:platform, which the agent reads, one in her own scope. */
const NOTES = [
  itemFor(1, {
    scope: "team:platform",
    content: "the release freeze starts monday",
  }) as unknown as MemoryItem,
  itemFor(2, { content: "dana's own release freeze notes" }) as unknown as MemoryItem,
];

async function served(mode: "credentials" | "waiver" | "waiver-keys" = "credentials") {
  const dir = await tempDir();
  const { creds, keys, iss } = await credentials(dir);
  const { db, workspace } = attestedWorkspace();
  for (const it of NOTES) {
    const { event } = await workspace.plane.write(DANA, it, NOW);
    if (event.decision !== "allow") throw new Error(`seed: ${event.reason}`);
  }
  const auth: AppAuth | undefined =
    mode === "credentials"
      ? { mode: "credentials", credentials: creds, resource: BASE }
      : { mode: "insecure-loopback" };
  const ws =
    mode === "waiver-keys"
      ? workspaceOf(workspace.deps, {
          store: workspace.store,
          audienceDirectory: audienceDirectory({ keys: openKeyStore(keys.path) }),
        })
      : workspace;
  const errors: unknown[] = [];
  const app = createApp(ws, {
    port: PORT,
    now: () => NOW,
    onError: (e) => errors.push(e),
    ...(auth === undefined ? {} : { auth }),
  });
  const guard = async (audience?: string[], token: string = keys.dana) => {
    const response = await app.fetch(
      new Request(`${BASE}/api/v1/guard`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(mode === "credentials" ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          actor: asDana,
          question: "release freeze",
          ...(audience === undefined ? {} : { audience }),
        }),
      }),
    );
    const text = await response.text();
    return { status: response.status, text, body: JSON.parse(text) as Record<string, unknown> };
  };
  const events = () => db.prepare("SELECT count(*) AS n FROM events").get()?.n;
  return { app, guard, keys, iss, events, errors, db };
}

const itemIds = (body: Record<string, unknown>) =>
  ((body.items as { id: string }[] | undefined) ?? []).map((i) => i.id).sort();

describe("POST /guard with an audience (card GV34)", () => {
  it("narrows to what the asker and every resolved member may read", async () => {
    const s = await served();
    const alone = await s.guard();
    expect(alone.status).toBe(200);
    expect(itemIds(alone.body)).toEqual(NOTES.map((n) => n.id).sort());
    // The agent (a key) reads team:platform; it reaches no person scope.
    const withAgent = await s.guard([AGENT.id]);
    expect(withAgent.status, withAgent.text).toBe(200);
    expect(itemIds(withAgent.body)).toEqual([NOTES[0]?.id]);
    // eve (a subject of the issuer) reads nothing of dana's.
    const withEve = await s.guard([EVE.id]);
    expect(withEve.status, withEve.text).toBe(200);
    expect(itemIds(withEve.body)).toEqual([]);
    // The asker's own id changes nothing.
    const withSelf = await s.guard([DANA.id]);
    expect(itemIds(withSelf.body)).toEqual(itemIds(alone.body));
    expect(s.errors).toEqual([]);
  });

  it("refuses an audience naming an id the server holds no credential for, alike whichever id, recording nothing", async () => {
    const s = await served();
    const before = s.events();
    const refusals = [
      await s.guard(["person:nobody"]),
      await s.guard([AGENT.id, "person:nobody"]),
      await s.guard(["person:zed", EVE.id]),
      await s.guard(["role:anyone"]),
    ];
    for (const r of refusals) {
      expect(r.status).toBe(400);
      expect(r.text).toBe(refusals[0]?.text);
      expect(r.text).not.toContain("nobody");
      expect(r.text).not.toContain("zed");
    }
    expect((refusals[0]?.body.error as { message?: string } | undefined)?.message).toBe(
      UNRESOLVED_AUDIENCE,
    );
    expect(s.events()).toBe(before);
  });

  it("a revoked key's actor no longer resolves; an id held twice resolves to each", async () => {
    const s = await served();
    const old: HeldActor = {
      id: "person:old",
      level: "team",
      memberships: ["team:platform"],
      source: "user",
    };
    const made = createKey(s.keys.path, { actor: old, expires: EXPIRES, now: NOW });
    expect(itemIds((await s.guard([old.id])).body)).toEqual([NOTES[0]?.id]);
    revokeKey(s.keys.path, made.record.id, NOW);
    expect((await s.guard([old.id])).status).toBe(400);
    // A second key for the agent naming no membership: the agent now resolves
    // to both, and the one reading nothing narrows the answer to nothing.
    createKey(s.keys.path, { actor: { ...AGENT, memberships: [] }, expires: EXPIRES, now: NOW });
    expect(itemIds((await s.guard([AGENT.id])).body)).toEqual([]);
  });

  it("answers an audience of 1,000 ids, half of them held twice, and never says how many credentials it holds", async () => {
    const s = await served();
    // One key's record, copied for each person: scrypt runs once, not 1,500 times.
    const file = JSON.parse(readFileSync(s.keys.path, "utf8")) as {
      keys: { id: string; actor: HeldActor }[];
    };
    const model = file.keys[0] as (typeof file.keys)[number];
    let n = 0;
    const hold = (id: string, memberships: string[]) =>
      file.keys.push({
        ...model,
        id: (0xa00000000000 + n++).toString(16),
        actor: { id, level: "team", memberships, source: "user" } as HeldActor,
      });
    const people = Array.from({ length: GUARD_AUDIENCE_MAX }, (_, i) => `person:c${i}`);
    for (const [i, id] of people.entries()) {
      hold(id, ["team:platform", "team:payments"]);
      if (i % 2 === 1) hold(id, ["team:platform"]);
    }
    writeFileSync(s.keys.path, JSON.stringify(file));
    const g = await s.guard(people);
    expect(g.status, g.text).toBe(200);
    expect(itemIds(g.body)).toEqual([NOTES[0]?.id]);
    // One of the thousand is held a third time, reading nothing: it narrows.
    hold(people[1] as string, []);
    writeFileSync(s.keys.path, JSON.stringify(file));
    const narrowed = await s.guard(people);
    expect(narrowed.status, narrowed.text).toBe(200);
    expect(itemIds(narrowed.body)).toEqual([]);
    // One id more than the limit is refused by the request's own shape, no credential counted.
    const over = await s.guard([...people, AGENT.id]);
    expect(over.status).toBe(400);
    expect(over.text).not.toMatch(/150[0-9]/);
  });

  // The stack check of cards GV32b and GV34: the subjects file is reread when
  // a token is presented or by the watch, so an asker with an API key met the
  // member as the file had it before. No watch runs here.
  it("a member narrowed in the subjects file, then taken out of it, counts so at the next guard, the asker holding a key", async () => {
    const s = await served();
    const file = JSON.parse(readFileSync(s.iss.subjects, "utf8")) as {
      subjects: { actor: HeldActor }[];
    };
    const eve = file.subjects.find((x) => x.actor.id === EVE.id) as (typeof file.subjects)[number];
    const write = () => writeFileSync(s.iss.subjects, JSON.stringify(file));
    eve.actor = { ...EVE, level: "team", memberships: ["team:platform"] };
    write();
    expect(itemIds((await s.guard([EVE.id])).body)).toEqual([NOTES[0]?.id]);
    eve.actor = { ...EVE, level: "team", memberships: [] };
    write();
    const narrowed = await s.guard([EVE.id]);
    expect(narrowed.status, narrowed.text).toBe(200);
    expect(itemIds(narrowed.body)).toEqual([]);
    file.subjects = file.subjects.filter((x) => x !== eve);
    write();
    const before = s.events();
    expect((await s.guard([EVE.id])).status).toBe(400);
    expect(s.events()).toBe(before);
    expect(s.errors).toEqual([]);
  });

  it("a subjects file that no longer loads fails every guard with an audience until it is mended, never answering by a key's wider actor", async () => {
    const s = await served();
    const good = readFileSync(s.iss.subjects, "utf8");
    // eve, a subject who reads nothing of dana's, also holds a key that reads team:platform.
    const wide: HeldActor = { ...EVE, level: "team", memberships: ["team:platform"] };
    createKey(s.keys.path, { actor: wide, expires: EXPIRES, now: NOW });
    expect(itemIds((await s.guard([EVE.id])).body)).toEqual([]);
    writeFileSync(s.iss.subjects, "{ not json");
    const before = s.events();
    for (let i = 0; i < 2; i++) {
      const broken = await s.guard([EVE.id]);
      expect(broken.status).toBe(500);
      expect(broken.text).not.toContain(String(NOTES[0]?.id));
    }
    // A key's own guard, naming no one else, needs no subject.
    expect((await s.guard()).status).toBe(200);
    expect(s.events()).toBe(Number(before) + 1);
    writeFileSync(s.iss.subjects, good);
    const mended = await s.guard([EVE.id]);
    expect(mended.status, mended.text).toBe(200);
    expect(itemIds(mended.body)).toEqual([]);
  });

  it("with no credentials, resolves from the workspace's --audience-keys, and refuses every audience without one", async () => {
    const bare = await served("waiver");
    expect((await bare.guard()).status).toBe(200);
    const refused = await bare.guard([AGENT.id]);
    expect(refused.status).toBe(400);
    expect((refused.body.error as { message: string }).message).toBe(UNRESOLVED_AUDIENCE);
    const keyed = await served("waiver-keys");
    const answered = await keyed.guard([AGENT.id]);
    expect(answered.status, answered.text).toBe(200);
    expect(itemIds(answered.body)).toEqual([NOTES[0]?.id]);
  });
});

describe("what else reads a guard an audience narrowed (found when card GV34 was stacked on card GV35)", () => {
  async function narrowed() {
    const s = await served();
    const post = async (path: string, body: object) => {
      const r = await s.app.fetch(
        new Request(`${BASE}/api/v1${path}`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${s.keys.dana}` },
          body: JSON.stringify(body),
        }),
      );
      return { status: r.status, body: (await r.json()) as Record<string, unknown> };
    };
    const heard = await s.guard([AGENT.id]);
    expect(itemIds(heard.body)).toEqual([NOTES[0]?.id]);
    return { s, post, decision: String(heard.body.decision_id) };
  }

  it("explain, the timeline and the decision export say what it returned and that it had an audience, never the item kept out or a member", async () => {
    const { s, post, decision } = await narrowed();
    const kept = String(NOTES[1]?.id);
    const explained = await post(`/explain/${decision}`, { actor: asDana });
    expect(explained.status).toBe(200);
    expect(JSON.stringify(explained.body)).toContain(String(NOTES[0]?.id));
    expect(JSON.stringify(explained.body)).not.toContain(kept);
    expect(JSON.stringify(explained.body)).not.toContain(AGENT.id);
    const listed = await post("/events", { actor: asDana });
    const event = (
      listed.body.events as { id: string; reason: string; item_ids?: string[] }[]
    ).find((e) => e.id === decision);
    expect(event?.reason).toMatch(/; guard; audience 1 (?:hmac-)?sha256:\S+$/);
    expect(JSON.stringify(event)).not.toContain(kept);
    expect(JSON.stringify(event)).not.toContain(AGENT.id);
    // The export reads the stored event: its counts kept, the audience's clause withheld whole.
    const body = JSON.parse(
      String(s.db.prepare("SELECT body FROM events WHERE id = ?").get(decision)?.body),
    ) as MemoryEvent;
    expect(readGuard(body)?.audience?.size).toBe(1);
    const exported = exportedReason(body.reason, "read");
    expect(exported.text).toMatch(/; guard; \[withheld\]$/);
    expect(exported.text).not.toMatch(/sha256/);
    expect(s.errors).toEqual([]);
  });

  it("the why-not explains the asker's own guard, and takes no audience (card GV34b)", async () => {
    const { post } = await narrowed();
    const asked = { actor: asDana, item_id: String(NOTES[1]?.id), text: "release freeze" };
    const why = await post("/explain-absent", { ...asked, guard: {} });
    expect(why.body).toMatchObject({ answered: true, absent: false });
    const named = await post("/explain-absent", { ...asked, guard: { audience: [AGENT.id] } });
    expect(named.status).toBe(400);
  });

  it("a workload's guard step that names an audience is refused, never replayed without it", async () => {
    const { post } = await narrowed();
    const step = { op: "guard", as: "dana", at: NOW, question: "release freeze" };
    const workload = (steps: object[]) => ({ id: "w", actors: { dana: DANA }, steps });
    expect((await post("/simulate", { workload: workload([step]) })).status).toBe(200);
    const refused = await post("/simulate", {
      workload: workload([{ ...step, audience: [AGENT.id] }]),
    });
    expect(refused.status).toBe(400);
  });
});

describe("resolveAudience (card GV34), pure over a directory", () => {
  it("asks for every id at once, so one version of the key file answers for them all", async () => {
    const dir = await tempDir();
    const path = join(dir, "keys.json");
    createKey(path, { actor: AGENT, expires: EXPIRES, now: NOW });
    createKey(path, { actor: DANA, expires: EXPIRES, now: NOW });
    const keys = openKeyStore(path);
    let asked = 0;
    const counted = {
      ...keys,
      actors: (...a: Parameters<typeof keys.actors>) => {
        asked++;
        return keys.actors(...a);
      },
    };
    const ids = [AGENT.id, DANA.id, ...Array.from({ length: 50 }, (_, i) => `person:z${i}`)];
    expect(resolveAudience(audienceDirectory({ keys: counted }), ids, EVE.id, NOW)).toBeUndefined();
    expect(asked).toBe(1);
    const held = resolveAudience(
      audienceDirectory({ keys: counted }),
      ids.slice(0, 2),
      EVE.id,
      NOW,
    );
    expect(held?.map((a) => a.id)).toEqual([AGENT.id, DANA.id]);
    expect(asked).toBe(2);
  });

  it("looks up every id, leaves the asker out, and fails when any id resolves to none", async () => {
    const dir = await tempDir();
    const path = join(dir, "keys.json");
    createKey(path, { actor: AGENT, expires: EXPIRES, now: NOW });
    createKey(path, { actor: { ...AGENT, memberships: [] }, expires: EXPIRES, now: NOW });
    createKey(path, { actor: AGENT, expires: EXPIRES, now: NOW });
    const directory = audienceDirectory({ keys: openKeyStore(path) });
    // Two distinct actors for the agent; the repeated key adds none.
    const got = resolveAudience(directory, [AGENT.id, DANA.id, AGENT.id], DANA.id, NOW);
    expect(got?.map((a) => a.memberships)).toEqual([["team:platform"], []]);
    expect(resolveAudience(directory, [DANA.id], DANA.id, NOW)).toEqual([]);
    expect(resolveAudience(directory, [AGENT.id, "person:x"], DANA.id, NOW)).toBeUndefined();
    expect(resolveAudience(undefined, [AGENT.id], DANA.id, NOW)).toBeUndefined();
    // An expired key resolves to nothing after its expiry.
    expect(resolveAudience(directory, [AGENT.id], DANA.id, EXPIRES)).toBeUndefined();
  });
});

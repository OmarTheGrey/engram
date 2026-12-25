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
import { join } from "node:path";
import type { MemoryItem } from "@engram/core";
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
  return { guard, keys, iss, events, errors, db };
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

describe("resolveAudience (card GV34), pure over a directory", () => {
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

// Card GV32b on the served side: the opener records the policy a governed
// workspace opens under, the membership watch records what the key and
// subjects files configure at each reread, the first guard after a recorded
// policy change is kept apart as after_policy_reload (card GV23), and a
// file that no longer loads records nothing (never everyone removed).
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Actor, POLICY_CHANGE_ID, PROCESS_PRINCIPAL } from "@engram/core";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { type Credentials, openCredentials } from "../src/auth.ts";
import { GuardStatsResponse } from "../src/contract.ts";
import { GOVERNANCE_REREAD_MS, watchMemberships } from "../src/governance.ts";
import { createKey, fileStamp, loadStamped } from "../src/keys.ts";
import { openWorkspace } from "../src/workspace.ts";
import { tempDir } from "./auth-helpers.ts";
import { id, NOW, PORT } from "./helpers.ts";

const EXPIRES = "2027-06-01T00:00:00.000Z";

/** A governed workspace on the log `db` under `policy`, its ids from `base`. */
function governed(db: string, home: string, policy: string, base: number, actor?: string) {
  let n = 0;
  return openWorkspace({
    db,
    policy,
    cwd: home,
    home,
    env: {},
    newId: () => id(base + ++n),
    governance: { actor: () => actor, now: () => NOW },
  });
}

const gateRules = (w: ReturnType<typeof governed>) =>
  w.plane
    .events()
    .filter((e) => e.op === "gate")
    .map((e) => e.policy_id);

describe("the opener records the policy (card GV32b)", () => {
  it("takes the first open as the baseline, records a change once, and names --as or the process principal", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const a = governed(db, dir, "medium", 1_000);
    a.open();
    expect(a.governance?.policy()).toMatchObject({ event: null, baseline: true });
    expect(a.governance?.takePolicyChange()).toBe(false);
    a.close();
    const b = governed(db, dir, "medium", 2_000);
    b.open();
    expect(b.governance?.policy()).toMatchObject({ event: null, baseline: false });
    b.close();
    const c = governed(db, dir, "strict", 3_000, "person:ops");
    c.open();
    const recorded = c.governance?.policy()?.event;
    expect(recorded).toMatchObject({
      op: "gate",
      policy_id: POLICY_CHANGE_ID,
      actor: "person:ops",
      item_id: null,
      scope_from: null,
      scope_to: null,
    });
    // The first guard after it is the policy change's, and only the first.
    expect(c.governance?.takePolicyChange()).toBe(true);
    expect(c.governance?.takePolicyChange()).toBe(false);
    expect(gateRules(c)).toEqual([POLICY_CHANGE_ID]);
    c.close();
    const d = governed(db, dir, "medium", 4_000);
    d.open();
    expect(d.governance?.policy()?.event?.actor).toBe(PROCESS_PRINCIPAL);
    d.close();
  });

  it("an ungoverned opener records nothing and stamps nothing", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const w = openWorkspace({
      db,
      policy: "medium",
      cwd: dir,
      home: dir,
      env: {},
      newId: () => id(9),
    });
    w.open();
    expect(w.governance).toBeUndefined();
    expect(w.deps.db.prepare("SELECT COUNT(*) AS n FROM governance_heads").get()?.n).toBe(0);
    w.close();
  });
});

// Most routes call the plane, but an offboarding, a keyed fact, a finding's or
// a hold's resolution and the background adoption call core with the
// workspace's deps: the handle's own stamp names the policy on those too.
describe("every event a governed workspace appends names the policy (card GV32b)", () => {
  it("through a plane call, and through core called with the workspace's deps", async () => {
    const dir = await tempDir();
    const root = join(dir, "store");
    mkdirSync(root);
    let n = 0;
    const w = openWorkspace({
      db: join(dir, "engram.db"),
      policy: "medium",
      store: "files",
      root,
      owner: "dana",
      cwd: dir,
      home: dir,
      env: {},
      newId: () => id(9_000 + ++n),
      governance: { now: () => NOW },
    });
    w.open();
    const app = createApp(w, { port: PORT, now: () => NOW, onError: () => {} });
    const dana: Actor = {
      id: "person:dana",
      level: "person",
      memberships: ["person:dana"],
      source: "user",
    };
    const send = async (path: string, body: unknown) => {
      const r = await app.fetch(
        new Request(`http://127.0.0.1:${PORT}/api/v1${path}`, {
          method: "POST",
          body: JSON.stringify(body),
          headers: { "content-type": "application/json" },
        }),
      );
      expect(r.status, `${path}: ${await r.clone().text()}`).toBe(200);
    };
    await send("/twin/facts", {
      actor: dana,
      fact: { facet: "projects", key: "current", value: "the release" },
    });
    await send("/read", { actor: dana, text: "release" });
    await send("/erase", { actor: dana, person: "person:dana" });
    const events = w.plane.events();
    expect(new Set(events.map((e) => e.op)).size).toBeGreaterThan(1);
    const sha = w.governance?.policy()?.sha256;
    expect(
      events.filter((e) => e.policy_sha256 !== sha).map((e) => `${e.op} ${e.policy_id}`),
    ).toEqual([]);
    w.close();
  });
});
describe("the first guard after a recorded policy change (card GV23's cold path)", () => {
  it("is kept under after_policy_reload in place of first_after_start", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const first = governed(db, dir, "medium", 5_000);
    first.open();
    first.close();
    const w = governed(db, dir, "strict", 6_000);
    w.open();
    const app = createApp(w, { port: PORT, now: () => NOW, onError: () => {} });
    const dana: Actor = {
      id: "person:dana",
      level: "person",
      memberships: ["person:dana"],
      source: "user",
    };
    const send = async (path: string, body: unknown) =>
      (
        await app.fetch(
          new Request(`http://127.0.0.1:${PORT}/api/v1${path}`, {
            method: "POST",
            body: JSON.stringify(body),
            headers: { "content-type": "application/json" },
          }),
        )
      ).json();
    for (let i = 0; i < 2; i++) await send("/guard", { actor: dana, question: "release" });
    const s = GuardStatsResponse.parse(await send("/guard/stats", {}));
    expect(s.cold.after_policy_reload?.guards).toBe(1);
    expect(s.cold.first_after_start).toBeNull();
    expect(s.warm.guards).toBe(1);
    w.close();
  });
});

/** A key file holding one key per [actor, memberships], and the credentials over it. */
async function keyFile(dir: string, keys: [string, string[]][]) {
  const path = join(dir, "keys.json");
  // Seeded bytes, so no key of the test is random.
  let seed = 0;
  const random = (size: number) => Buffer.alloc(size, ++seed % 256);
  const write = (list: [string, string[]][]) => {
    rmSync(path, { force: true });
    for (const [actor, memberships] of list)
      createKey(path, {
        actor: { id: actor, level: "person", memberships, source: "user" },
        expires: EXPIRES,
        now: NOW,
        random,
      });
  };
  write(keys);
  const credentials = openCredentials({ keys: path }, (p) => p) as Credentials;
  return { path, credentials, write };
}

describe("the membership watch (card GV32b)", () => {
  it("takes the first reread as the baseline, then records one event per changed actor and none when nothing changed", async () => {
    const dir = await tempDir();
    const w = governed(join(dir, "engram.db"), dir, "medium", 7_000);
    w.open();
    const { credentials, write, path } = await keyFile(dir, [["person:dana", ["person:dana"]]]);
    let tick: (() => void) | undefined;
    const watch = watchMemberships(w, credentials, {
      now: () => NOW,
      clock: {
        now: () => 0,
        every: (_ms, run) => {
          tick = run;
          return () => {};
        },
      },
    });
    expect(watch?.interval_ms).toBe(GOVERNANCE_REREAD_MS);
    expect(await watch?.start()).toMatchObject({ events: [], baseline: true });
    expect(await watch?.check()).toMatchObject({ events: [], baseline: false });
    // The operator widens dana and adds eve; the next check records each once.
    write([
      ["person:dana", ["person:dana", "team:core"]],
      ["person:eve", ["person:eve"]],
    ]);
    const changed = await watch?.check();
    expect(changed?.events.map((e) => e.reason.match(/configured for (\S+)/)?.[1])).toEqual([
      "person:dana",
      "person:eve",
    ]);
    for (const e of changed?.events ?? []) {
      expect(e.actor).toBe(PROCESS_PRINCIPAL);
      expect(e.reason).not.toContain(path);
      expect(e.reason).toContain("key file");
    }
    expect(await watch?.check()).toMatchObject({ events: [] });
    // A file that no longer loads records nothing, then its mend is checked as usual.
    writeFileSync(path, "{ not json");
    const errors: unknown[] = [];
    const broken = watchMemberships(w, credentials, {
      now: () => NOW,
      onError: (e) => errors.push(e),
      clock: { now: () => 0, every: () => () => {} },
    });
    expect(await broken?.check()).toBeNull();
    expect(errors.length).toBe(1);
    expect(w.plane.events().filter((e) => e.op === "gate").length).toBe(2);
    // Dana's key revoked by an edit: her memberships are recorded as removed.
    write([["person:eve", ["person:eve"]]]);
    // The interval's check finds it, as a request's would.
    expect(tick).toBeDefined();
    tick?.();
    const removed = await watch?.check();
    const gates = w.plane.events().filter((e) => e.op === "gate");
    expect(gates.length).toBe(3);
    expect(removed?.events.length ?? 0).toBeLessThanOrEqual(1);
    expect(gates.at(-1)?.reason).toContain("removed person:dana, team:core");
    watch?.stop();
    broken?.stop();
    w.close();
  });

  it("two surfaces over one log with different files each record their own changes, never the other's back each interval", async () => {
    const dir = await tempDir();
    mkdirSync(join(dir, "a"));
    mkdirSync(join(dir, "b"));
    const w = governed(join(dir, "engram.db"), dir, "medium", 7_500);
    w.open();
    const one = await keyFile(join(dir, "a"), [["person:dana", ["person:dana"]]]);
    const two = await keyFile(join(dir, "b"), [["person:eve", ["person:eve"]]]);
    const over = (credentials: Credentials) =>
      watchMemberships(w, credentials, {
        now: () => NOW,
        clock: { now: () => 0, every: () => () => {} },
      });
    const a = over(one.credentials);
    const b = over(two.credentials);
    const gates = () => w.plane.events().filter((e) => e.op === "gate").length;
    await a?.start();
    expect(gates()).toBe(0);
    // B starts under other files: dana is no longer configured by them, eve is.
    await b?.start();
    expect(gates()).toBe(2);
    for (let i = 0; i < 3; i++) {
      await a?.check();
      await b?.check();
    }
    expect(gates()).toBe(2);
    // A change of A's own file is recorded, against the log's heads.
    one.write([["person:dana", ["person:dana", "team:core"]]]);
    const changed = await a?.check();
    expect(changed?.events.some((e) => e.reason.includes("for person:dana"))).toBe(true);
    a?.stop();
    b?.stop();
    w.close();
  });

  it("a subjects file that no longer loads keeps failing until mended, so no one is recorded as removed", async () => {
    const dir = await tempDir();
    const w = governed(join(dir, "engram.db"), dir, "medium", 8_000);
    w.open();
    const subjects = join(dir, "subjects.json");
    const jwks = join(dir, "jwks.json");
    const issuer = "https://issuer.test";
    writeFileSync(jwks, JSON.stringify({ keys: [] }));
    const map = (memberships: string[]) =>
      JSON.stringify({
        version: 1,
        subjects: [
          {
            issuer,
            subject: "sub-1",
            actor: { id: "person:dana", level: "person", memberships, source: "user" },
          },
        ],
      });
    writeFileSync(subjects, map(["person:dana"]));
    let credentials: Credentials;
    try {
      credentials = openCredentials({ issuer, jwks, subjects }, (p) => p) as Credentials;
    } catch (e) {
      // The subjects file's shape is the auth module's; this test needs one that loads.
      throw new Error(`subjects fixture refused: ${String(e)}`);
    }
    const errors: unknown[] = [];
    const watch = watchMemberships(w, credentials, {
      now: () => NOW,
      onError: (e) => errors.push(e),
      clock: { now: () => 0, every: () => () => {} },
    });
    expect(await watch?.start()).toMatchObject({ baseline: true });
    writeFileSync(subjects, "{ broken");
    expect(await watch?.check()).toBeNull();
    // Unchanged and still broken: it fails again, never reads the emptied map as no one.
    expect(await watch?.check()).toBeNull();
    expect(errors.length).toBe(2);
    expect(w.plane.events().filter((e) => e.op === "gate")).toEqual([]);
    writeFileSync(subjects, map(["person:dana", "team:core"]));
    const mended = await watch?.check();
    expect(mended?.events.length).toBe(1);
    expect(mended?.events[0]?.reason).toContain("subjects file");
    watch?.stop();
    w.close();
  });
});

const BASE = `http://127.0.0.1:${PORT}`;

// The review of card GV32b: a server started --as person:alice recorded bob's
// membership change under her id, and her own key was then shown it.
describe("who is shown a recorded membership change over HTTP (card GV32b)", () => {
  it("its subject and the audit scope's history, never the actor whose process recorded it", async () => {
    const dir = await tempDir();
    const w = governed(join(dir, "engram.db"), dir, "medium", 10_000, "person:alice");
    w.open();
    const path = join(dir, "keys.json");
    let seed = 100;
    const key = (actor: string, memberships: string[], source: "user" | "model" = "user") =>
      createKey(path, {
        actor: { id: actor, level: "person", memberships, source },
        expires: EXPIRES,
        now: NOW,
        random: (size) => Buffer.alloc(size, ++seed % 256),
      }).key;
    const alice = key("person:alice", ["person:alice"]);
    const agent = key("person:alice", ["person:alice"], "model");
    const bob = key("person:bob", ["person:bob"]);
    const ida = key("person:ida", ["role:audit"]);
    const credentials = openCredentials({ keys: path }, (p) => p) as Credentials;
    const watch = watchMemberships(w, credentials, {
      now: () => NOW,
      clock: { now: () => 0, every: () => () => {} },
    });
    await watch?.start();
    // A second key of bob's, with one scope more.
    const wider = key("person:bob", ["person:bob", "role:payroll"]);
    expect(wider).not.toBe(bob);
    await watch?.check();
    const app = createApp(w, {
      port: PORT,
      now: () => NOW,
      onError: () => {},
      auth: { mode: "credentials", credentials, resource: BASE },
    });
    const ask = async (route: string, who: string, memberships: string[], bearer: string) => {
      const r = await app.fetch(
        new Request(`${BASE}/api/v1${route}`, {
          method: "POST",
          body: JSON.stringify({ actor: { id: who, level: "person", memberships } }),
          headers: { "content-type": "application/json", authorization: `Bearer ${bearer}` },
        }),
      );
      const text = await r.text();
      expect(r.status, text).toBe(200);
      return text;
    };
    for (const bearer of [alice, agent])
      for (const route of ["/events", "/events/attestations", "/policy/history"]) {
        const text = await ask(route, "person:alice", ["person:alice"], bearer);
        expect(text, route).not.toContain("role:payroll");
        expect(text, route).not.toContain("person:bob");
        expect(text, route).not.toContain("engram/membership/change");
      }
    // Bob is shown his own; the auditor every change, with who recorded it.
    expect(await ask("/events", "person:bob", ["person:bob"], bob)).toContain("role:payroll");
    const history = JSON.parse(await ask("/policy/history", "person:ida", ["role:audit"], ida)) as {
      changes: { recorded_by: string }[];
      notes: string[];
    };
    expect(history.changes.map((c) => c.recorded_by)).toEqual(["person:alice"]);
    expect(history.notes.join(" ")).toContain("person:alice");
    // The notes name the recorder to an auditor only.
    const own = JSON.parse(await ask("/policy/history", "person:bob", ["person:bob"], bob)) as {
      notes: string[];
    };
    expect(own.notes.join(" ")).not.toContain("person:alice");
    watch?.stop();
    w.close();
  });
});

describe("the credential files' stamp (the review of card GV32b)", () => {
  it("is taken before the file loads, so an edit made while it loads is found at the next check", async () => {
    const path = join(await tempDir(), "subjects.json");
    writeFileSync(path, "one");
    const loaded = loadStamped(path, (p) => {
      const text = readFileSync(p, "utf8");
      writeFileSync(p, "one and two");
      return text;
    });
    expect(loaded.value).toBe("one");
    expect(loaded.stamp).not.toBe(fileStamp(path));
  });
});

describe("a workspace opened to record no policy change (the review of card GV32b)", () => {
  it("leaves the log and its head as they are, and names both policies to an auditor", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    const first = governed(db, dir, "medium", 11_000);
    first.open();
    const medium = first.governance?.policy()?.sha256 as string;
    first.close();
    const w = openWorkspace({
      db,
      policy: "strict",
      cwd: dir,
      home: dir,
      env: {},
      newId: () => id(11_900),
      governance: { now: () => NOW, record: false },
    });
    w.open();
    expect(w.governance?.policy()).toBeUndefined();
    expect(w.governance?.takePolicyChange()).toBe(false);
    expect(w.plane.events()).toEqual([]);
    const app = createApp(w, { port: PORT, now: () => NOW, onError: () => {} });
    const history = async (memberships: string[]) =>
      (await (
        await app.fetch(
          new Request(`${BASE}/api/v1/policy/history`, {
            method: "POST",
            body: JSON.stringify({ actor: { id: "person:ida", level: "person", memberships } }),
            headers: { "content-type": "application/json" },
          }),
        )
      ).json()) as { policy: { sha256: string } | null; notes: string[] };
    const shown = await history(["role:audit"]);
    expect(shown.policy?.sha256).toBe(medium);
    const differs = shown.notes.find((n) => n.includes("not the policy the log last recorded"));
    expect(differs).toContain(medium);
    expect(differs?.match(/[0-9a-f]{64}/g)).toHaveLength(2);
    // To anyone else neither the head nor a note names the recorded policy.
    const other = await history(["person:ida"]);
    expect(other.policy).toBeNull();
    expect(other.notes.join(" ")).not.toContain(medium);
    w.close();
  });
});

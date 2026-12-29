// Card E8.20: the routes the CLI's machine-only operations gained, beyond the
// contract tests: POST /erase refuses a receipt before anything is erased
// (no digest key, a chain that does not verify), answers a deny with no
// statement, and gives a receipt's statement that holds no content and no
// name; POST /audit/export counts only what its caller may see. On a files
// store and a SQLite log in a temporary folder, through the generated client.
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { allEvents, DELEGATED_PLAN_ID, DELEGATED_STALE_ID, openSqlite } from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { openCredentials } from "../src/auth.ts";
import * as C from "../src/contract.ts";
import { createKey } from "../src/keys.ts";
import { openWorkspace } from "../src/workspace.ts";
import { BASE, dana, eve, id, itemFor, NOW, PORT, testWorkspace } from "./helpers.ts";

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const SECRET = "Dana's locker code is 4417";
const user = { ...dana, source: "user" as const };

/** A served workspace over a files store and a SQLite log, as openWorkspace opens it for every surface. */
async function opened(seed = true, at?: string) {
  const dir = at ?? mkdtempSync(join(tmpdir(), "engram-e820-"));
  dirs.push(dir);
  let n = 0;
  const open = () =>
    openWorkspace({
      root: join(dir, "mem"),
      owner: "dana",
      db: join(dir, "engram.db"),
      requireStore: true,
      cwd: dir,
      home: dir,
      env: {},
      newId: () => id(++n),
    });
  const ws = open();
  ws.open();
  const app = createApp(ws, { port: PORT, now: () => NOW });
  const client = createEngramClient({ baseUrl: BASE, fetch: async (r) => app.fetch(r) });
  if (seed)
    for (const [k, content] of [SECRET, "Dana prefers the blue runbook."].entries()) {
      const { data } = await client.POST("/api/v1/items", {
        body: { actor: user, item: itemFor(k + 1, { content }) },
      });
      expect(data?.event.decision).toBe("allow");
    }
  const files = () => readdirSync(join(dir, "mem")).filter((f) => f.endsWith(".md"));
  return { dir, ws, client, files };
}

describe("POST /erase", () => {
  it("a receipt over a log that does not verify is refused before anything is erased", async () => {
    const { dir, ws, files } = await opened();
    ws.close();
    const log = openSqlite(join(dir, "engram.db"));
    log.prepare("UPDATE chain SET hash = ? WHERE pos = 1").run("0".repeat(64));
    log.close();
    const again = await opened(false, dir);
    const { response, error } = await again.client.POST("/api/v1/erase", {
      body: { actor: user, person: "person:dana", receipt: true },
    });
    expect(response.status).toBe(400);
    expect(error).toMatchObject({ error: { code: "invalid_call" } });
    expect(JSON.stringify(error)).toContain("nothing was erased and no receipt is written");
    expect(files()).toHaveLength(2);
    again.ws.close();
  });

  it("a receipt needs the log's digest key: a workspace that keeps none is refused, nothing erased", async () => {
    const { client } = testWorkspace({ store: true });
    await client.POST("/api/v1/items", { body: { actor: user, item: itemFor(1) } });
    const { response, error } = await client.POST("/api/v1/erase", {
      body: { actor: user, person: "person:dana", receipt: true },
    });
    expect(response.status).toBe(400);
    expect(JSON.stringify(error)).toContain("digest key");
    const read = await client.POST("/api/v1/read", { body: { actor: dana, text: "fact" } });
    expect(read.data?.items).toHaveLength(1);
  });

  it("a model-sourced actor is denied: nothing erased, no statement", async () => {
    const { ws, client, files } = await opened();
    const { data } = await client.POST("/api/v1/erase", {
      body: { actor: { ...dana, source: "model" }, person: "person:dana", receipt: true },
    });
    const body = C.EraseResponse.parse(data);
    expect(body.report.decision).toBe("deny");
    expect(body.statement).toBeNull();
    expect(files()).toHaveLength(2);
    ws.close();
  });

  it("a user-sourced member erases; the statement holds counts and hashes, no content and no name", async () => {
    const { ws, client, files } = await opened();
    const { data } = await client.POST("/api/v1/erase", {
      body: { actor: user, person: "person:dana", receipt: true, reclaim: true },
    });
    const body = C.EraseResponse.parse(data);
    expect(body.report.decision).toBe("allow");
    expect(body.reclaimed).toEqual({ truncated: true });
    expect(files()).toHaveLength(0);
    const statement = body.statement as { predicateType: string; predicate: Record<string, never> };
    expect(statement.predicateType).toBe("urn:engram:erasure-receipt:v1");
    expect(statement.predicate).toMatchObject({ results: { items_erased: 2 } });
    const text = JSON.stringify(statement);
    // The code as the memory words it, not the digits alone, which a random digest may hold (card GV49).
    for (const leak of ["locker", "code is 4417", "blue runbook", "dana", id(501)])
      expect(text).not.toContain(leak);
    ws.close();
  });
});

// Card GV69: once something is erased, the caller is told of it whatever
// fails after: a log that takes no more (500, in the plane's words, never
// the database's), or a receipt that cannot be made (its reason beside the
// report). The next call completes it.
describe("POST /erase after something is erased (card GV69)", () => {
  it("a log that takes no more: 500 says what stands and what to do, and the next call completes it", async () => {
    const { ws, client, files } = await opened();
    const { db, adapter } = ws.deps;
    const [list, transaction] = [adapter.list, db.transaction];
    adapter.list = async () => {
      db.transaction = () => {
        throw new Error("database is locked");
      };
      return [];
    };
    const body = { actor: user, person: "person:dana", receipt: true };
    const failed = await client.POST("/api/v1/erase", { body });
    adapter.list = list;
    db.transaction = transaction;
    expect(failed.response.status).toBe(500);
    const said = JSON.stringify(failed.error);
    expect(said).toContain("2 items of person:dana are erased, and that stands");
    expect(said).toContain("offboard person:dana again");
    expect(said).not.toContain("locked");
    expect(files()).toHaveLength(0);
    const { data } = await client.POST("/api/v1/erase", { body });
    const again = C.EraseResponse.parse(data);
    expect(again.report.reason).toContain("completes the offboarding begun at");
    expect(again.statement).toMatchObject({
      predicate: { earlier: [{ report_seq: null, results: { items_erased: 2 } }] },
    });
    ws.close();
  });

  it("a store that lists nothing: the answer names no scope of another's, and their timelines are as before", async () => {
    const { ws, client } = await opened();
    const carol = { ...user, id: "person:carol", memberships: ["person:carol"] };
    const dave = { ...user, id: "person:dave", memberships: ["person:dave", "team:secret"] };
    for (const [k, actor, scope] of [
      [11, carol, "person:carol"],
      [12, dave, "team:secret"],
    ] as const) {
      const { data } = await client.POST("/api/v1/items", {
        body: { actor, item: itemFor(k, { scope, content: `A note of ${scope}` }) },
      });
      expect(data?.event.decision).toBe("allow");
    }
    const seen = async () =>
      Promise.all(
        [carol, dave].map(
          async (actor) => (await client.POST("/api/v1/events", { body: { actor } })).data,
        ),
      );
    const before = await seen();
    const { adapter } = ws.deps;
    const list = adapter.list;
    adapter.list = async (scope) => {
      const e = new Error(`EACCES: permission denied, scandir '/srv/engram/${scope}'`);
      throw Object.assign(e, { code: "EACCES" });
    };
    const { data } = await client.POST("/api/v1/erase", {
      body: { actor: user, person: "person:dana" },
    });
    adapter.list = list;
    const answer = C.EraseResponse.parse(data);
    expect(answer.report.unfinished).toEqual(["3 scopes not swept"]);
    expect(JSON.stringify(answer)).toContain("2 scopes person:dana is not a member of (EACCES)");
    expect(JSON.stringify(answer)).not.toMatch(/carol|dave|secret/);
    expect(await seen()).toEqual(before);
    ws.close();
  });

  it("a receipt that cannot be made: the report is answered with why, and no statement", async () => {
    const { ws, client } = await opened();
    // The chain cannot be read once the erasure has committed (the sweep follows it).
    let broken = false;
    const { db } = ws.deps;
    const prepare = db.prepare;
    db.prepare = (sql) => {
      if (/chain_checkpoints/.test(sql) && broken) throw new Error("the chain could not be read");
      return prepare.call(db, sql);
    };
    const { adapter } = ws.deps;
    const list = adapter.list;
    adapter.list = async (scope) => {
      broken = true;
      return list.call(adapter, scope);
    };
    const { data } = await client.POST("/api/v1/erase", {
      body: { actor: user, person: "person:dana", receipt: true },
    });
    const answer = C.EraseResponse.parse(data);
    expect(answer.report.decision).toBe("allow");
    expect(answer.statement).toBeNull();
    expect(answer.receipt_error).toBe("the chain could not be read");
    ws.close();
  });
});

// Card GV50, item 4 (ADR 0071's amendment of 2026-12-23): POST /erase takes
// the safeguards every other person act has. A delegate key's offboarding
// names the plan POST /acts/plan words for it as it stands: none, or a stale
// one, is one deny event and nothing erased; the current one erases, and the
// begun event's reason names it as the agent's act. Under --insecure-loopback
// the route is refused 403 unverified_actor before the plane is called.
describe("POST /erase under delegated authority (card GV50, item 4)", () => {
  const EXPIRES = "2027-06-01T00:00:00.000Z";
  async function delegated() {
    const o = await opened();
    const path = join(o.dir, "keys.json");
    const delegate = createKey(path, {
      actor: user,
      expires: EXPIRES,
      now: NOW,
      delegate: true,
    }).key;
    const own = createKey(path, { actor: user, expires: EXPIRES, now: NOW }).key;
    const credentials = openCredentials({ keys: path }, (p) => p);
    if (credentials === undefined) throw new Error("no credentials");
    const app = createApp(o.ws, {
      port: PORT,
      now: () => NOW,
      auth: { mode: "credentials", credentials, resource: BASE },
    });
    const call = async (route: string, key: string, body: unknown) => {
      const r = await app.fetch(
        new Request(`${BASE}/api/v1${route}`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          body: JSON.stringify(body),
        }),
      );
      return { status: r.status, body: (await r.json()) as Record<string, unknown> };
    };
    const reasons = () => {
      o.ws.close();
      const log = openSqlite(join(o.dir, "engram.db"));
      const out = allEvents(log).map((e) => [e.policy_id, e.reason] as const);
      log.close();
      return out;
    };
    return { ...o, call, delegate, own, reasons };
  }
  const planOf = async (d: Awaited<ReturnType<typeof delegated>>) => {
    const r = await d.call("/acts/plan", d.delegate, {
      actor: user,
      act: "offboard",
      id: "person:dana",
    });
    expect(r.status).toBe(200);
    return r.body.plan as string;
  };
  const report = (r: { body: Record<string, unknown> }) =>
    r.body.report as { decision: string; events: { policy_id: string }[] };

  it("the plane words the offboarding's plan as it stands", async () => {
    const d = await delegated();
    // Its count and the sha256 of its items' ids (card GV50's review).
    expect(await planOf(d)).toMatch(
      /^offboard person:dana: erase 2 items of person:dana \(ids sha256:[0-9a-f]{64}\); this cannot be undone$/,
    );
    d.ws.close();
  });

  it("a delegate key naming no plan is refused: one deny event, nothing erased", async () => {
    const d = await delegated();
    const r = await d.call("/erase", d.delegate, { actor: user, person: "person:dana" });
    expect(r.status).toBe(200);
    expect(report(r).decision).toBe("deny");
    expect(report(r).events.map((e) => e.policy_id)).toEqual([DELEGATED_PLAN_ID]);
    expect(d.files()).toHaveLength(2);
    d.ws.close();
  });

  it("a delegate key naming a stale plan is refused: the person scope changed since", async () => {
    const d = await delegated();
    const plan = await planOf(d);
    const w = await d.call("/items", d.own, {
      actor: user,
      item: itemFor(3, { content: "Dana's third note." }),
    });
    expect((w.body.event as { decision: string }).decision).toBe("allow");
    const r = await d.call("/erase", d.delegate, { actor: user, person: "person:dana", plan });
    expect(report(r).decision).toBe("deny");
    expect(report(r).events.map((e) => e.policy_id)).toEqual([DELEGATED_STALE_ID]);
    expect(d.files()).toHaveLength(3);
    d.ws.close();
  });

  it("a delegate key naming the current plan erases, and the record names it as the agent's act", async () => {
    const d = await delegated();
    const plan = await planOf(d);
    const r = await d.call("/erase", d.delegate, { actor: user, person: "person:dana", plan });
    expect(report(r).decision).toBe("allow");
    expect(d.files()).toHaveLength(0);
    const begun = d.reasons().find(([rule]) => rule === "engram/offboard/begin");
    expect(begun?.[1]).toContain(
      `an agent's act for person:dana under its delegated authority, on the plan ${JSON.stringify(plan)}`,
    );
  });

  it("the person's own key names no plan and erases as before", async () => {
    const d = await delegated();
    const r = await d.call("/erase", d.own, { actor: user, person: "person:dana" });
    expect(report(r).decision).toBe("allow");
    const begun = d.reasons().find(([rule]) => rule === "engram/offboard/begin");
    expect(begun?.[1]).not.toContain("an agent's act");
  });

  it("a self-asserted actor (--insecure-loopback) is refused 403 unverified_actor; nothing erased", async () => {
    const o = await opened();
    const app = createApp(o.ws, {
      port: PORT,
      now: () => NOW,
      auth: { mode: "insecure-loopback" },
    });
    const r = await app.fetch(
      new Request(`${BASE}/api/v1/erase`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actor: user, person: "person:dana" }),
      }),
    );
    expect(r.status).toBe(403);
    expect(JSON.stringify(await r.json())).toContain("unverified_actor");
    expect(o.files()).toHaveLength(2);
    o.ws.close();
  });
});

describe("POST /audit/export", () => {
  it("counts only the events its caller may see", async () => {
    const { ws, client } = await opened();
    const window = { from: "2026-01-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z" };
    const counted = async (actor: typeof dana) => {
      const { data } = await client.POST("/api/v1/audit/export", { body: { actor, ...window } });
      return (
        C.AuditExportResponse.parse(data).statement as {
          predicate: { events: { counted: number } };
        }
      ).predicate.events.counted;
    };
    expect(await counted(dana)).toBe(2);
    expect(await counted(eve)).toBe(0);
    ws.close();
  });

  // Card GV59d4: the console's chain page asks so, and draws how far it is.
  it("with within_ms says how far the verification is, then answers the statement it answers without", async () => {
    const { ws, client } = await opened();
    // More entries than two pages of the chain, so a step that reads one says it is not done.
    for (let k = 0; k < 1100; k++) await ws.plane.read(user, { at: NOW });
    const body = { actor: dana, from: "2026-01-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z" };
    const whole = await client.POST("/api/v1/audit/export", { body });
    expect(whole.data).not.toHaveProperty("progress");
    const told: { read: number; of: number; counted: number }[] = [];
    let last: unknown;
    let check: string | undefined;
    for (let asked = 0; last === undefined && asked < 1000; asked++) {
      const { data } = await client.POST("/api/v1/audit/export", {
        body: { ...body, within_ms: 1, ...(check === undefined ? {} : { check }) },
      });
      const answer = C.AuditExportResponse.parse(data);
      check = answer.progress?.check;
      if (answer.progress === undefined) last = answer.statement;
      else {
        expect(answer).not.toHaveProperty("statement");
        told.push(answer.progress);
      }
    }
    expect(last).toEqual(whole.data?.statement);
    expect(told.length).toBeGreaterThan(0);
    for (const [n, p] of told.entries()) {
      expect(p.read + p.counted).toBeGreaterThanOrEqual(
        (told[n - 1]?.read ?? 0) + (told[n - 1]?.counted ?? 0),
      );
      expect(p.read).toBeLessThanOrEqual(p.of);
    }
    ws.close();
  });

  it("with within_ms a log that does not verify is refused as without", async () => {
    const { dir, ws } = await opened();
    ws.close();
    const log = openSqlite(join(dir, "engram.db"));
    log.prepare("UPDATE chain SET hash = ? WHERE pos = 1").run("0".repeat(64));
    log.close();
    const again = await opened(false, dir);
    const body = { actor: dana, from: "2026-01-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z" };
    const whole = await again.client.POST("/api/v1/audit/export", { body });
    const stepped = await again.client.POST("/api/v1/audit/export", {
      body: { ...body, within_ms: 100 },
    });
    expect(whole.error).toMatchObject({ error: { code: "broken_chain" } });
    expect(stepped.error).toEqual(whole.error);
    again.ws.close();
  });

  // The review of card GV49's blocking finding: the caller is a holder of the
  // statement it is served, so nothing in it may tell an item a facet
  // withhold keeps from the caller from one never shared with it (ADR 0069).
  it("serves a co-member the same statement whether a facet withhold keeps an item from it or the item was never shared", async () => {
    const helper = { id: "person:helper", level: "person" as const, memberships: ["person:dana"] };
    const fact = { facet: "expertise", key: "databases", value: "Postgres" };
    const served = async (withheld: boolean) => {
      const { ws, client } = await opened(false);
      const owner = withheld
        ? user
        : {
            id: "person:zed",
            level: "person" as const,
            memberships: ["person:zed"],
            source: "user" as const,
          };
      const written = await client.POST("/api/v1/items", {
        body: {
          actor: owner,
          item: itemFor(1, {
            content: fact,
            scope: owner.id,
            owner: owner.id,
            provenance: {
              kind: "user",
              ref: "gv49",
              hash: `sha256:${"0".repeat(64)}`,
              actor: owner.id,
            },
          }),
        },
      });
      expect(written.data?.event.decision).toBe("allow");
      const held = await client.POST("/api/v1/withhold", {
        body: { actor: owner, facet: "expertise" },
      });
      expect(held.response.status).toBe(200);
      const { data } = await client.POST("/api/v1/audit/export", {
        body: { actor: helper, from: "2026-01-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z" },
      });
      ws.close();
      const statement = C.AuditExportResponse.parse(data).statement as {
        predicate: Record<string, unknown>;
      };
      // The log's own id and head differ between two logs by design.
      const { log: _log, ...rest } = statement.predicate;
      return rest;
    };
    expect(await served(true)).toEqual(await served(false));
  });
});

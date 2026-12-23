// Card E8.20: the routes the CLI's machine-only operations gained, beyond the
// contract tests: POST /erase refuses a receipt before anything is erased
// (no digest key, a chain that does not verify), answers a deny with no
// statement, and gives a receipt's statement that holds no content and no
// name; POST /audit/export counts only what its caller may see. On a files
// store and a SQLite log in a temporary folder, through the generated client.
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openSqlite } from "@engram/core";
import { createEngramClient } from "@engram/sdk";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import * as C from "../src/contract.ts";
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

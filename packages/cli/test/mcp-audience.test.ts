// Card GV34 over `engram mcp --http` with credentials, the transport several
// people share: memory_guard's audience resolves from the credentials the
// transport authenticates its sessions with, as engram serve's does from its
// own. With a key file: an id it holds narrows the answer, one it does not is
// refused whole, and a key revoked while the session lives stops resolving,
// the file being read live. With an issuer: from its subjects file. The first
// build gave the in-process app behind the transport no directory, so every
// audience was refused there (the review's second finding). And
// `--audience-keys` is refused where it would do nothing: beside credentials,
// and under --tools c7, which has no memory_guard.

import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { createPlane, loadPreset, type MemoryItem, migrate, openSqlite } from "@engram/core";
import { answerFields } from "@engram/mcp";
import { createKey, revokeKey } from "@engram/server";
import { describe, expect, it } from "vitest";
import { cli, logEvents, NOW, tempDir, testId, VALID_FROM } from "./helpers.ts";

const EXPIRES = "2099-12-01T00:00:00.000Z";
const held = (name: string, source: "user" | "model" = "user") => ({
  id: `person:${name}`,
  level: "person" as const,
  memberships: [`person:${name}`, "team:platform"],
  source,
});
const DANA = held("dana", "model");
const SAM = held("sam");
const TEAM_NOTE = testId(860_001);
const OWN_NOTE = testId(860_002);

/** A log holding dana's note for the team and one of her own. */
async function log(): Promise<{ dir: string; db: string }> {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const raw = openSqlite(db);
  migrate(raw);
  let n = 0;
  const plane = createPlane({
    db: raw,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => testId(861_000 + ++n),
  });
  for (const [id, scope, content] of [
    [TEAM_NOTE, "team:platform", "The reorg date is the first of March."],
    [OWN_NOTE, DANA.id, "My guess: the reorg date slips to April."],
  ] as const) {
    const w = await plane.write(
      { ...DANA, source: "user" },
      {
        id,
        class: "semantic",
        scope,
        owner: DANA.id,
        content,
        provenance: { kind: "user", ref: "t", hash: `sha256:${"0".repeat(64)}`, actor: DANA.id },
        confidence: 0.9,
        valid_from: VALID_FROM,
        valid_to: null,
        ttl: null,
        grants: [],
        version: 1,
        lineage: [],
        status: "active",
        store_ref: null,
        schema_version: 1,
      } as unknown as MemoryItem,
      NOW,
    );
    expect(w.event.decision, w.event.reason).toBe("allow");
  }
  raw.close();
  return { dir, db };
}

/** A free loopback port. */
const freePort = () =>
  new Promise<number>((done, fail) => {
    const probe = createServer();
    probe.once("error", fail);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => done(typeof address === "object" && address ? address.port : 0));
    });
  });

type RpcResult = {
  isError?: boolean;
  content?: { text: string }[];
  structuredContent?: { items?: { item_id: string }[] };
};

/** One JSON-RPC message to a streamable HTTP server, its reply JSON or a server-sent event. */
async function rpc(url: string, body: object, token: string, session?: string) {
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${token}`,
      ...(session === undefined ? {} : { "mcp-session-id": session }),
    },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  const data = text.includes("data:")
    ? (text.split("\n").find((l) => l.startsWith("data:")) ?? "").slice(5)
    : text;
  return {
    session: r.headers.get("mcp-session-id") ?? undefined,
    message: JSON.parse(data || "{}") as { result?: RpcResult },
  };
}

/**
 * Runs `engram mcp --http` with `flags`, opens a session as `token`'s actor
 * and gives `use` its memory_guard: the ids returned, or the refusal's text.
 */
async function withSession(
  flags: readonly string[],
  token: (resource: string) => string,
  use: (guard: (audience?: string[]) => Promise<string[] | string>) => Promise<void>,
): Promise<void> {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}/mcp`;
  const bearer = token(url);
  const stop = new AbortController();
  const running = cli(["mcp", "--http", String(port), ...flags, "--toolsets", "govern"], {
    stop: stop.signal,
  });
  try {
    let init: Awaited<ReturnType<typeof rpc>> | undefined;
    for (let i = 0; i < 200 && init === undefined; i++)
      init = await rpc(
        url,
        {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-06-18",
            capabilities: {},
            clientInfo: { name: "t", version: "0" },
          },
        },
        bearer,
      ).catch(async () => {
        await new Promise((wait) => setTimeout(wait, 50));
        return undefined;
      });
    const session = init?.session;
    if (session === undefined) throw new Error(`no session: ${JSON.stringify(init?.message)}`);
    await rpc(url, { jsonrpc: "2.0", method: "notifications/initialized" }, bearer, session).catch(
      () => undefined,
    );
    let n = 10;
    await use(async (audience) => {
      const { message } = await rpc(
        url,
        {
          jsonrpc: "2.0",
          id: n++,
          method: "tools/call",
          params: {
            name: "memory_guard",
            arguments: {
              question: "the reorg date",
              ...(audience === undefined ? {} : { audience }),
            },
          },
        },
        bearer,
        session,
      );
      const r = message.result;
      if (r === undefined) throw new Error(JSON.stringify(message));
      return r.isError === true
        ? (r.content?.[0]?.text ?? "")
        : ((answerFields(r)?.items ?? []) as { item_id: string }[]).map((i) => i.item_id).sort();
    });
  } finally {
    stop.abort();
    const r = await running;
    expect(r.code, r.err).toBe(0);
  }
}

const REFUSED = "the audience names an actor this server holds no credential for";

describe("engram mcp --http with credentials resolves memory_guard's audience from them (card GV34)", () => {
  it("from the key file, read live: a held id narrows, an unknown one refuses, a revoked key's stops resolving", async () => {
    const { dir, db } = await log();
    const keys = join(dir, "keys.json");
    const now = new Date().toISOString();
    const dana = createKey(keys, { actor: DANA, expires: EXPIRES, now }).key;
    const sam = createKey(keys, { actor: SAM, expires: EXPIRES, now });
    await withSession(
      ["--keys", keys, "--db", db],
      () => dana,
      async (guard) => {
        expect(await guard()).toEqual([TEAM_NOTE, OWN_NOTE]);
        // sam reads the team's note and not dana's own.
        expect(await guard([SAM.id])).toEqual([TEAM_NOTE]);
        expect(await guard([DANA.id])).toEqual([TEAM_NOTE, OWN_NOTE]);
        // Reads alone: the watch of card GV32b records the revocation as a membership change.
        const reads = () => logEvents(db).filter((e) => e.op === "read").length;
        const before = reads();
        const unknown = await guard(["person:nobody"]);
        expect(unknown).toContain(REFUSED);
        expect(await guard([SAM.id, "person:zed"])).toBe(unknown);
        // sam's key revoked while dana's session lives: as an id never held.
        revokeKey(keys, sam.record.id, new Date().toISOString());
        expect(await guard([SAM.id])).toBe(unknown);
        expect(reads()).toBe(before);
        expect(await guard()).toEqual([TEAM_NOTE, OWN_NOTE]);
      },
    );
  });

  // The stack check's question, which readers of the credential files card
  // GV32b's reread does not reach: a session kept the actor its credential
  // named when it began, so dana went on reading team notes after she left.
  it("a session whose own key's memberships change in the file ends, and a new one reads by them", async () => {
    const { dir, db } = await log();
    const keys = join(dir, "keys.json");
    const now = new Date().toISOString();
    const dana = createKey(keys, { actor: DANA, expires: EXPIRES, now }).key;
    const file = JSON.parse(readFileSync(keys, "utf8")) as { keys: { actor: typeof DANA }[] };
    await withSession(
      ["--keys", keys, "--db", db],
      () => dana,
      async (guard) => {
        expect(await guard()).toEqual([TEAM_NOTE, OWN_NOTE]);
        for (const k of file.keys) k.actor = { ...DANA, memberships: ["person:dana"] };
        writeFileSync(keys, JSON.stringify(file));
        await expect(guard()).rejects.toThrow(/Session ended: what this credential may read/);
        // It stays ended; the client starts another.
        await expect(guard()).rejects.toThrow(/Session ended/);
      },
    );
    await withSession(
      ["--keys", keys, "--db", db],
      () => dana,
      async (guard) => expect(await guard()).toEqual([OWN_NOTE]),
    );
  });

  it("from the subjects file of an issuer", async () => {
    const { dir, db } = await log();
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const jwks = join(dir, "jwks.json");
    writeFileSync(
      jwks,
      JSON.stringify({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k1", use: "sig" }] }),
    );
    const issuer = "https://issuer.example";
    const subjects = join(dir, "subjects.json");
    writeFileSync(
      subjects,
      JSON.stringify({
        version: 1,
        subjects: [
          { issuer, subject: "sub-dana", actor: DANA },
          { issuer, subject: "sub-sam", actor: SAM },
        ],
      }),
    );
    const token = (aud: string) => {
      const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
      const iat = Math.floor(Date.now() / 1000) - 60;
      const input = `${part({ alg: "EdDSA", kid: "k1" })}.${part({ iss: issuer, sub: "sub-dana", aud, iat, exp: iat + 3600 })}`;
      return `${input}.${sign(null, Buffer.from(input), privateKey).toString("base64url")}`;
    };
    await withSession(
      ["--issuer", issuer, "--jwks", jwks, "--subjects", subjects, "--db", db],
      token,
      async (guard) => {
        expect(await guard()).toEqual([TEAM_NOTE, OWN_NOTE]);
        expect(await guard([SAM.id])).toEqual([TEAM_NOTE]);
        expect(await guard(["person:nobody"])).toContain(REFUSED);
        // dana's own subject narrowed while the session lives: it ends, as a key's does.
        const file = JSON.parse(readFileSync(subjects, "utf8")) as {
          subjects: { actor: object }[];
        };
        (file.subjects[0] as { actor: object }).actor = { ...DANA, memberships: ["person:dana"] };
        writeFileSync(subjects, JSON.stringify(file));
        await expect(guard()).rejects.toThrow(/Session ended: what this credential may read/);
      },
    );
  });

  it("--audience-keys is refused beside credentials, and with --tools c7, which has no memory_guard", async () => {
    const keys = join(await tempDir(), "keys.json");
    createKey(keys, { actor: SAM, expires: EXPIRES, now: new Date().toISOString() });
    const beside = await cli(["mcp", "--http", "0", "--keys", keys, "--audience-keys", keys]);
    expect(beside.code).toBe(2);
    expect(beside.err).toContain("--audience-keys");
    const c7 = await cli(["mcp", "--as", "person:dana", "--tools", "c7", "--audience-keys", keys]);
    expect(c7.code).toBe(2);
    expect(c7.err).toContain("--audience-keys");
    expect(c7.err).toContain("--tools c7");
    // And before an install writes an entry that could not start.
    const entry = await cli([
      ...["mcp", "install", "generic", "--print", "--as", "person:dana"],
      ...["--tools", "c7", "--audience-keys", keys],
    ]);
    expect(entry.code).toBe(2);
    expect(entry.err).toContain("--tools c7");
  });
});

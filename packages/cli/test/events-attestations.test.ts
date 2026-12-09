// `engram events --attestations` (card TW4, ADR 0066): beside each event the
// actor may see, whose act it was, from POST /events/attestations. In
// process every act is unattested (the CLI's own acts carry no row), never
// shown as a person's; over --server with a key file, an act made with the
// person's own key reads `your key` with that key's id, an act made with the
// key marked for delegation reads `your agent`, and nobody else's key id is
// printed. Without the flag `engram events` is one request, as before.
import { join } from "node:path";
import { openSqlite } from "@engram/core";
import { type Listening, listen, openCredentials, openWorkspace } from "@engram/server";
import { afterAll, describe, expect, it } from "vitest";
import type { Fetch } from "../src/connect.ts";
import { cli, HOME, logEvents, NOW, tempDir, testId } from "./helpers.ts";

const EXPIRES = "2026-12-25T12:00:00.000Z";

const servers: { server: Listening; close: () => void }[] = [];
afterAll(async () => {
  for (const s of servers) {
    await s.server.close();
    s.close();
  }
});

interface Attested {
  seq: number;
  status: string;
  method: string | null;
  delegated: boolean;
  subject: string | null;
  source: string | null;
}

describe("engram events --attestations", () => {
  it("in process: one line per event, unattested, and the route's entries with --json", async () => {
    const root = await tempDir();
    const db = join(await tempDir(), "engram.db");
    const store = ["--root", root, "--db", db, "--owner", "dana"];
    expect((await cli(["write", ...store, "--content", "Dana's note."])).code).toBe(0);
    const paths: string[] = [];
    const transport =
      (next: Fetch): Fetch =>
      async (request) => {
        paths.push(`${request.method} ${new URL(request.url).pathname}`);
        return next(request);
      };
    const before = logEvents(db).length;
    const r = await cli(["events", "--owner", "dana", "--db", db, "--attestations"], {
      transport,
    });
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    expect(paths).toEqual(["POST /api/v1/events", "POST /api/v1/events/attestations"]);
    expect(logEvents(db)).toHaveLength(before);
    const lines = r.out.split("\n");
    expect(lines[0]).toBe("events person:dana may see: 1 event");
    expect(lines[3]).toMatch(
      /^ {4}whose act: you, unverified: Your act by the source its write states/,
    );
    expect(r.out).toContain("source user, as the plane recorded it on the write");
    const json = await cli(["events", "--owner", "dana", "--db", db, "--attestations", "--json"]);
    const answer = JSON.parse(json.out) as { events: { seq: number }[]; attestations: Attested[] };
    expect(Object.keys(answer)).toEqual(["events", "attestations"]);
    expect(answer.attestations.map((a) => [a.seq, a.status])).toEqual(
      answer.events.map((e) => [e.seq, "unattested"]),
    );
    // Without the flag, the command's answer is as before: the events alone.
    const plain = await cli(["events", "--owner", "dana", "--db", db, "--json"]);
    expect(Object.keys(JSON.parse(plain.out))).toEqual(["events"]);
  });

  // Fix pass of PR #298: a row edited in the database is not trusted to be
  // printable. The server records only checked names (auth.ts identifier);
  // a row written around it must still not drive the terminal.
  it("prints a tampered act claim with no escape sequence, control or bidi character", async () => {
    const root = await tempDir();
    const db = join(await tempDir(), "engram.db");
    const store = ["--root", root, "--db", db, "--owner", "dana"];
    expect((await cli(["write", ...store, "--content", "Dana's note."])).code).toBe(0);
    expect((await cli(["write", ...store, "--content", "Dana's other note."])).code).toBe(0);
    const [first, second] = logEvents(db);
    if (first === undefined || second === undefined) throw new Error("no events");
    const log = openSqlite(db);
    const insert = log.prepare(
      "INSERT INTO event_attestations (seq, event_id, surface, method, actor, issuer, subject, act) VALUES (?, ?, 'http', 'jwt', 'person:dana', 'https://issuer.example', 'sub-dana', ?)",
    );
    insert.run(first.seq, first.id, '{"sub":"agent:sam\\u001b]0;pwned\\u0007\\u001b[2J"}');
    insert.run(second.seq, second.id, '{"client_id":"x‮evil next"}');
    log.close();
    const r = await cli(["events", "--owner", "dana", "--db", db, "--attestations"]);
    expect(r.code).toBe(0);
    const whose = r.out.split("\n").filter((l) => l.startsWith("    whose act:"));
    expect(whose).toHaveLength(2);
    for (const line of whose) {
      expect(line).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);
      expect(line).toContain("an act claim that cannot be shown");
      expect(line).not.toContain("pwned");
    }
  });

  it("over --server: your key, your agent, and no other actor's key id", async () => {
    const root = await tempDir();
    let n = 0;
    const workspace = openWorkspace({
      root,
      owner: "dana",
      db: ":memory:",
      cwd: root,
      home: HOME,
      env: {},
      newId: () => testId(870_000 + ++n),
    });
    workspace.open();
    const keys = join(await tempDir(), "keys.json");
    const make = async (as: string, extra: string[] = []) => {
      const made = await cli([
        ...["key", "create", "--keys", keys, "--as", as, "--member", as],
        ...["--source", "user", "--expires", EXPIRES, ...extra],
      ]);
      expect(made.code).toBe(0);
      return made.out.split("\n")[0] ?? "";
    };
    const person = await make("person:dana");
    const agent = await make("person:dana", ["--delegate"]);
    const eve = await make("person:eve");
    const credentials = openCredentials({ keys }, (p) => p);
    if (credentials === undefined) throw new Error("no credentials");
    const server = await listen(workspace, { port: 0, now: () => NOW, auth: { credentials } });
    servers.push({ server, close: () => workspace.close() });
    const as = ["--server", server.url, "--owner", "dana"];
    expect(
      (await cli(["write", ...as, "--content", "By hand."], { env: { ENGRAM_TOKEN: person } }))
        .code,
    ).toBe(0);
    expect(
      (await cli(["write", ...as, "--content", "By the agent."], { env: { ENGRAM_TOKEN: agent } }))
        .code,
    ).toBe(0);
    const eveAs = ["--server", server.url, "--as", "person:eve", "--member", "person:eve"];
    expect(
      (await cli(["write", ...eveAs, "--content", "Eve's own."], { env: { ENGRAM_TOKEN: eve } }))
        .code,
    ).toBe(0);
    const r = await cli(["events", ...as, "--attestations"], { env: { ENGRAM_TOKEN: person } });
    expect(r.code).toBe(0);
    expect(r.out).toContain("whose act: your key: person:dana by API key, over the HTTP API");
    expect(r.out).toContain("whose act: your agent: An agent's act on your delegated authority");
    expect(r.out).toContain("source model, as the plane recorded it on the write");
    const json = await cli(["events", ...as, "--attestations", "--json"], {
      env: { ENGRAM_TOKEN: person },
    });
    const answer = JSON.parse(json.out) as { attestations: Attested[] };
    expect(answer.attestations.map((a) => [a.method, a.delegated, a.source])).toEqual([
      ["api_key", false, "user"],
      ["delegated", true, "model"],
    ]);
    // The key ids are dana's own, and eve's key id is printed nowhere.
    const idOf = (key: string) => key.split("_")[1];
    for (const a of answer.attestations) expect(a.subject).not.toBeNull();
    expect(json.out).not.toContain(String(idOf(eve)));
    expect(r.out).not.toContain("person:eve");
  });
});

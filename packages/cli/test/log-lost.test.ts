// The second review of card GV21, at the CLI: a CLI-supplied MCP tool (an
// import, an erasure) whose log went away part of the way answers the outcome
// the error's code names, whose `next:` line never says to make the call
// again; and `engram doctor` says when a lease's session ended under a server
// that may still be running, and when the Postgres driver installed is not the
// patched one.
import { randomUUID } from "node:crypto";
import {
  DbConnectionLostError,
  LeaseLostError,
  postgresDriverPatched,
  takeWriterLease,
} from "@engram/core";
import { describe, expect, it } from "vitest";
import { migrate } from "../../core/src/db/migrate.ts";
import { openInSchema, postgresUrl } from "../../core/test/db/backends.ts";
import { result } from "../src/connect.ts";
import { checkLease } from "../src/doctor.ts";
import { type CliTool, runTool, type ToolContext } from "../src/tools/index.ts";
import { NOW } from "./helpers.ts";

const answering = (status: number, code: string) =>
  ({
    name: "memory_import",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    disclosure: { from: "own", reason: "a stand-in" },
    run: async () =>
      result({
        response: new Response(null, { status }),
        error: { error: { code, message: "the server's words" } },
      }),
  }) as unknown as CliTool;

const SESSION = {
  launch: {},
  content: { id: "person:dana", level: "person", memberships: ["person:dana"], source: "model" },
} as unknown as ToolContext;

describe("a CLI-supplied MCP tool whose log could not answer", () => {
  it.each([
    [503, "log_unavailable", "log_unavailable"],
    [503, "lease_lost", "lease_lost"],
    [503, "no_store", "failure"],
    [500, "internal", "failure"],
  ])("%i %s is the outcome %s", async (status, code, outcome) => {
    const r = await runTool(answering(status, code), {}, SESSION);
    expect(r).toMatchObject({ ok: false, outcome });
    expect(r.text).toContain("the server's words");
  });

  // A tool may run core in this process (a log's check, a key's rotation): the driver's words name the database.
  it.each([
    [
      "log_unavailable",
      new DbConnectionLostError("postgres: read ECONNRESET 10.0.0.5:5432", true),
      /is not known/,
    ],
    ["lease_lost", new LeaseLostError("epoch 1 at 10.0.0.5"), /another server took it over/],
  ] as const)(
    "%s met in this process is told in core's words, never the driver's",
    async (outcome, thrown, said) => {
      const tool = {
        ...answering(503, outcome),
        run: async () => {
          throw thrown;
        },
      } as unknown as CliTool;
      const r = await runTool(tool, {}, SESSION);
      expect(r).toMatchObject({ ok: false, outcome });
      expect(r.text).toMatch(said);
      expect(r.text).not.toMatch(/10\.0\.0\.5|ECONN|postgres:/);
    },
  );
});

describe.skipIf(postgresUrl() === undefined)("engram doctor's lease check on Postgres", () => {
  const schema = `t${process.pid}_${process.env.VITEST_POOL_ID ?? "0"}_990021`;
  const target = () => ({
    backend: "postgres" as const,
    url: `${postgresUrl()}?search_path=${schema}`,
    label: "pg",
    source: "flag" as const,
  });

  it("says a lease whose session ended may be taken back by a server still running, and warns of an unpatched driver", () => {
    const db = openInSchema(postgresUrl() as string, schema);
    try {
      migrate(db);
      const own = openInSchema(postgresUrl() as string, schema);
      takeWriterLease(db, {
        token: randomUUID(),
        holder: "engram serve pid 101",
        at: NOW,
        connect: () => own,
      });
      expect(checkLease(target())).toEqual([
        "ok",
        expect.stringMatching(/^PostgreSQL \S+; held by engram serve pid 101, epoch 1/),
      ]);
      own.close();
      // The server ends the session a moment after it is closed; "; held by" and not
      // "last held by", which the answer waited for says as well.
      let said = checkLease(target());
      for (let i = 0; i < 50 && /; held by/.test(said[1]); i++) said = checkLease(target());
      expect(said[1]).toMatch(
        /not let go: its session ended \(a crash or a lost connection\), and a server still running takes it back within 10 seconds; the next server takes epoch 2/,
      );
      const [status, words] = checkLease(target(), () => false);
      expect(status).toBe("warn");
      expect(words).toMatch(/driver installed here is not the patched one.*run pnpm install/);
      // A bundled build that cannot tell says nothing.
      expect(checkLease(target(), () => undefined)[0]).toBe("ok");
    } finally {
      db.exec(`DROP SCHEMA ${schema} CASCADE`);
      db.close();
    }
  }, 60_000);

  it("the driver this checkout installed is the patched one", () => {
    expect(postgresDriverPatched()).toBe(true);
  });
});

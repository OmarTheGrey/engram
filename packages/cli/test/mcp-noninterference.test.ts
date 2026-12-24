// Card GV31's second fix pass: the tools `engram mcp` lists that do not
// answer from a route, in a pair of logs. Both logs hold dana's own writes
// and her key; the second also holds eve's write and eve's key, which dana
// may not read. Under --noninterference each tool that reads the whole log
// or the machine (CliTool.disclosure) answers dana alike in the two, paths
// aside: refused with a next line, or stripped to what no act of eve's
// moves. Without the option the same calls tell the two logs apart, so each
// refusal and strip closes a leak that was there. Every tool of the listing
// is classed (tools/noninterference.ts), and the classes are those
// NONINTERFERENCE_LIMITS names.

import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { listKeys, NONINTERFERENCE_LIMITS } from "@engram/server";
import { afterEach, describe, expect, it } from "vitest";
import { connect } from "../src/connect.ts";
import type { Io } from "../src/run.ts";
import { CLI_TOOLS, type CliTool, runTool, type ToolContext } from "../src/tools/index.ts";
import { AGENT_PROFILE_TOOLS, toolDisclosure, toolsUnder } from "../src/tools/noninterference.ts";
import { cli, NOW, tempDir } from "./helpers.ts";

const DANA = { id: "person:dana", level: "person" as const, memberships: ["person:dana"] };
const PROBES: Io["doctorProbes"] = {
  "adapter mem0": async () => ["ok", "a fixture probe"],
  "adapter letta": async () => ["ok", "a fixture probe"],
};
const tool = (name: string) => CLI_TOOLS.find((t) => t.name === name) as CliTool;
const open: { close(): void }[] = [];
afterEach(() => {
  for (const c of open.splice(0)) c.close();
});

/** Dana's key file, made once and copied into each log's workspace, so her keys agree. */
async function danaKeys(): Promise<string> {
  const dir = await tempDir();
  const keys = join(dir, "keys.json");
  const made = await cli(
    [
      "key",
      "create",
      "--keys",
      keys,
      "--as",
      DANA.id,
      "--source",
      "model",
      "--expires",
      "2027-06-01T00:00:00.000Z",
    ],
    { home: dir, cwd: dir, env: {} },
  );
  expect(made.code, made.err).toBe(0);
  return keys;
}

/** One log: dana's two notes and her key, and with `hidden` eve's note and eve's key too. */
async function log(keys: string, hidden: boolean, noninterference: boolean) {
  const home = await tempDir();
  const project = await tempDir();
  const engram = join(home, ".engram");
  const db = join(engram, "engram.db");
  const root = join(project, "mem");
  mkdirSync(engram, { recursive: true });
  mkdirSync(root);
  copyFileSync(keys, join(engram, "keys.json"));
  const as = (who: string) => ["--as", who, "--member", who, "--scope", who];
  const write = async (who: string, content: string) => {
    const w = await cli(
      ["write", "--root", root, "--owner", "dana", "--db", db, ...as(who), "--content", content],
      { home, cwd: project, env: {} },
    );
    expect(w.code, `${w.out} ${w.err}`).toBe(0);
  };
  await write(DANA.id, "Dana prefers the blue runbook.");
  await write(DANA.id, "Dana deploys on Tuesdays.");
  if (hidden) {
    await write("person:eve", "Eve is leaving in March.");
    const k = await cli(
      [
        "key",
        "create",
        "--keys",
        join(engram, "keys.json"),
        "--as",
        "person:eve",
        "--source",
        "model",
        "--expires",
        "2027-06-01T00:00:00.000Z",
      ],
      { home, cwd: project, env: {} },
    );
    expect(k.code, k.err).toBe(0);
  }
  let ids = 0;
  const io: Io = {
    out: () => undefined,
    err: () => undefined,
    cwd: project,
    home,
    now: () => NOW,
    newId: () => `01940000-0000-7000-8000-${String(++ids).padStart(12, "0")}`,
    env: {},
    nodeVersion: process.versions.node,
    repo: undefined,
    doctorProbes: PROBES,
  };
  const flags = { db, root, owner: "dana", ...(noninterference ? { noninterference: true } : {}) };
  const conn = connect(
    io,
    flags,
    // As engram mcp --noninterference opens its workspace (packages/cli/src/mcp.ts).
    () => ({
      db,
      root,
      owner: "dana",
      requireStore: false,
      ...(noninterference ? { responses: { noninterference: true } } : {}),
    }),
    (ws) => ws.open(),
  );
  open.push(conn);
  const ctx: ToolContext = {
    io,
    launch: flags,
    client: conn.client,
    authorityClient: conn.client,
    asAuthority: (fn) => fn(),
    content: { ...DANA, source: "model" },
    authority: { ...DANA, source: "user" },
    allowPaths: [],
  };
  /** A tool's answer as dana is given it, this log's own folders written as placeholders. */
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const answer = await runTool(tool(name), args, ctx);
    return JSON.stringify(answer)
      .replaceAll(JSON.stringify(home).slice(1, -1), "<home>")
      .replaceAll(JSON.stringify(project).slice(1, -1), "<project>");
  };
  return { call, engram };
}

/** Eve's key's id in a log's key file. */
const eveKey = (engram: string) =>
  listKeys(join(engram, "keys.json"), NOW).find((k) => k.actor.id === "person:eve")?.id as string;

/** The calls of each tool that reads the whole log or the machine, with the arguments each needs. */
const CALLS: [string, (eve: string) => Record<string, unknown>][] = [
  ["engram_doctor", () => ({})],
  ["engram_doctor", () => ({ disclosure: true })],
  ["engram_discover", () => ({})],
  ["engram_key_list", () => ({})],
  ["engram_key_revoke", (eve) => ({ id: eve })],
  ["engram_audit_ropa", () => ({ counts: true })],
  ["engram_log_verify", () => ({})],
  // Card GV3's projection check, the whole log's tables: refused alike.
  ["engram_log_verify", () => ({ projection: true })],
  ["engram_log_checkpoint", () => ({})],
  // Card GV18: the cuts, the whole log's again: refused alike.
  ["engram_log_rollup", () => ({ key: "signing.pem" })],
  ["engram_log_seal", () => ({ key: "signing.pem" })],
  // Card GV19: the rebuild answers the whole log's counts: refused alike.
  ["engram_log_rebuild", () => ({})],
  ["engram_audit_verify", () => ({ report: "audit.json" })],
  ["engram_verify_receipt", () => ({ receipt: "receipt.json" })],
  ["engram_operator_key_rotate", () => ({})],
  ["memory_erase", () => ({ person: DANA.id, receipt: "receipt.json", key: "signing.pem" })],
  [
    "engram_audit_export",
    () => ({
      from: "2026-01-01T00:00:00.000Z",
      to: "2027-01-01T00:00:00.000Z",
      key: "signing.pem",
      viewer: "whole_log",
    }),
  ],
];

describe("GV31: the tools that read the whole log, in a pair of logs", () => {
  it("every CLI tool and every agent profile tool is classed, and the whole-log ones are each refused, stripped or a listed limit", () => {
    const unclassed = [...CLI_TOOLS.map((t) => t.name), ...AGENT_PROFILE_TOOLS].filter(
      (name) => toolDisclosure(name) === undefined,
    );
    expect(unclassed).toEqual([]);
    for (const t of CLI_TOOLS) {
      expect(t.disclosure.reason.length, t.name).toBeGreaterThan(40);
      if (t.disclosure.from === "whole") expect(t.disclosure.under, t.name).toBeDefined();
    }
    // Each refused, stripped or listed tool is named where the limits are said.
    const limits = NONINTERFERENCE_LIMITS.join("\n");
    for (const name of [
      ...toolsUnder("refused"),
      ...toolsUnder("stripped"),
      ...toolsUnder("limit"),
    ])
      expect(limits, name).toContain(name);
    // Every whole-log tool's calls are made below.
    const called = new Set(CALLS.map(([name]) => name));
    expect(
      CLI_TOOLS.filter((t) => t.disclosure.under !== undefined && !called.has(t.name)).map(
        (t) => t.name,
      ),
    ).toEqual([]);
  });

  it("under --noninterference each answers alike whatever eve did; without it each tells the two logs apart", async () => {
    const keys = await danaKeys();
    const answers = async (noninterference: boolean) => {
      const l1 = await log(keys, false, noninterference);
      const l2 = await log(keys, true, noninterference);
      const eve = eveKey(l2.engram);
      const out: { name: string; a: string; b: string }[] = [];
      for (const [name, args] of CALLS)
        out.push({ name, a: await l1.call(name, args(eve)), b: await l2.call(name, args(eve)) });
      return out;
    };
    const shaped = await answers(true);
    expect(shaped.filter((x) => x.a !== x.b).map((x) => `${x.name}: ${x.a} | ${x.b}`)).toEqual([]);
    for (const x of shaped.filter((y) => toolDisclosure(y.name)?.under === "refused"))
      expect(x.a, x.name).toContain("refused under engram mcp --noninterference");
    expect(shaped.find((x) => x.name === "engram_key_revoke")?.a).toContain("no key");
    const plain = await answers(false);
    // The leaks each refusal or strip closes: the chain's size and head, the
    // counts, another's key and its owner.
    const differs = plain.filter((x) => x.a !== x.b).map((x) => x.name);
    for (const name of [
      "engram_key_list",
      "engram_key_revoke",
      "engram_audit_ropa",
      "engram_log_verify",
      "engram_log_checkpoint",
    ])
      expect(differs, name).toContain(name);
    expect(plain.find((x) => x.name === "engram_key_revoke")?.b).toContain("person:eve");
  }, 300_000);

  // Card GV31's third fix pass: the subject export's report under the option
  // counts nothing out of the subject's reach; the tool and the report's own
  // note say so, from the session's signal, never reading absence as zero.
  it("under --noninterference the subject export says what it does not count; without it, nothing of the kind", async () => {
    const keys = await danaKeys();
    const shaped = JSON.parse(await (await log(keys, true, true)).call("memory_export_subject"));
    expect(shaped.text).toContain("does not count the items out of your reach");
    expect(shaped.structured).toMatchObject({ noninterference: true, withheld_counted: false });
    const notes = (shaped.structured.report.notes as string[]).join("\n");
    expect(notes).toContain("the others are not counted");
    expect(notes).not.toContain("and counted otherwise");
    expect(JSON.stringify(shaped.structured.report)).not.toContain('"withheld"');
    const plain = JSON.parse(await (await log(keys, true, false)).call("memory_export_subject"));
    expect(plain.text).not.toContain("--noninterference");
    expect(plain.structured).not.toHaveProperty("noninterference");
    expect((plain.structured.report.notes as string[]).join("\n")).toContain(
      "and counted otherwise",
    );
  }, 300_000);
});

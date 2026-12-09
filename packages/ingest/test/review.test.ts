// Card TW21's review fix pass, on the readers and the walk: a session no
// person drove is not the person's typing (finding 3: Claude Code's SDK
// entrypoints and non-external user types, Codex's exec, mcp and subagent
// sources, ChatGPT's named user messages); a Claude Code transcript must be
// named for its session (finding 8); a session file outside its harness's
// folders is marked outside, and one inside is not (finding 8); files are
// streamed from disk a line at a time, and what a walk passes over is said
// with its reason (finding 7). Every input is invented.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { authorship } from "@engram/core";
import { afterAll, describe, expect, it } from "vitest";
import {
  chatgptExport,
  claudeCode,
  codex,
  drivenByPerson,
  harnessFolders,
  type IngestRecord,
  jsonLinesOf,
  readSources,
  type SourceInput,
  UnknownFormatError,
} from "../src/index.ts";

const dirs: string[] = [];
const tmp = async () => {
  const d = await mkdtemp(join(tmpdir(), "engram-ingest-review-"));
  dirs.push(d);
  return d;
};
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const input = (text: string, path = "s-1.jsonl"): SourceInput => {
  const bytes = new TextEncoder().encode(text);
  return { path, bytes, size: bytes.length, mtime: null, sha256: sha(bytes) };
};
const lines = (rows: unknown[]) => `${rows.map((r) => JSON.stringify(r)).join("\n")}\n`;
const own = (records: IngestRecord[]) =>
  records.filter((r) => authorship(r.author, { ids: [] }) === "own").map((r) => r.text);
const cc = (extra: Record<string, unknown>) => ({
  parentUuid: null,
  isSidechain: false,
  userType: "external",
  sessionId: "s-1",
  version: "2.1.0",
  type: "user",
  uuid: `u-${JSON.stringify(extra).length}`,
  timestamp: "2026-09-30T09:00:00.000Z",
  message: { role: "user", content: "A prompt the session holds." },
  ...extra,
});

describe("a session no person drove (finding 3)", () => {
  it("Claude Code: an SDK entrypoint or a user type other than external is automated, not the person's", () => {
    for (const extra of [
      { entrypoint: "sdk-ts" },
      { entrypoint: "sdk-cli" },
      { userType: "internal" },
    ]) {
      const r = claudeCode.read(input(lines([cc(extra)])));
      expect(own(r.records), JSON.stringify(extra)).toEqual([]);
      expect(r.records[0]?.kind).toBe("automated");
    }
    expect(own(claudeCode.read(input(lines([cc({ entrypoint: "cli" })]))).records)).toEqual([
      "A prompt the session holds.",
    ]);
  });

  it("Codex: exec, mcp, subagent, custom and internal sources, a non-user thread source and a subagent's thread are automated", () => {
    expect(drivenByPerson({ source: "cli" })).toBe(true);
    expect(drivenByPerson({ source: "vscode", thread_source: "user" })).toBe(true);
    expect(drivenByPerson({})).toBe(true);
    for (const meta of [
      { source: "exec" },
      { source: "mcp" },
      { source: { subagent: { review: {} } } },
      { source: { custom: "x" } },
      { source: "unknown" },
      { source: "cli", thread_source: "subagent" },
      { source: "cli", parent_thread_id: "t-0" },
      { source: "cli", agent_role: "explorer" },
    ])
      expect(drivenByPerson(meta), JSON.stringify(meta)).toBe(false);
    const rollout = (source: unknown) =>
      lines([
        {
          timestamp: "t",
          type: "session_meta",
          payload: { id: "t-1", cli_version: "0.64.0", source },
        },
        {
          timestamp: "t",
          type: "event_msg",
          payload: { type: "user_message", message: "Run the nightly job." },
        },
      ]);
    expect(own(codex.read(input(rollout("exec"))).records)).toEqual([]);
    expect(codex.read(input(rollout("mcp"))).records[1]?.kind).toBe("automated");
    expect(own(codex.read(input(rollout("cli"))).records)).toEqual(["Run the nightly job."]);
  });

  it("ChatGPT: a user message with an author name is that name's, not the person's, unless the name is theirs", () => {
    const text = JSON.stringify([
      {
        id: "c",
        mapping: {
          a: {
            id: "a",
            message: {
              id: "a",
              author: { role: "user", name: "teammate" },
              content: { content_type: "text", parts: ["Words a named author wrote."] },
            },
          },
        },
      },
    ]);
    const [record] = chatgptExport.read(input(text, "conversations.json")).records;
    expect(record?.kind).toBe("named");
    expect(
      authorship(record?.author ?? { role: "agent", id: null, typed: false }, { ids: [] }),
    ).toBe("other-person");
    expect(
      authorship(record?.author ?? { role: "agent", id: null, typed: false }, {
        ids: ["teammate"],
      }),
    ).toBe("own");
  });
});

describe("a Claude Code transcript is named for its session (finding 8)", () => {
  it("refuses a file whose name is not its session id", () => {
    expect(() => claudeCode.read(input(lines([cc({})]), "projects/p/forged.jsonl"))).toThrow(
      UnknownFormatError,
    );
    expect(() => claudeCode.read(input(lines([cc({})]), "projects/p/forged.jsonl"))).toThrow(
      /named forged\.jsonl but holds session s-1/,
    );
    expect(claudeCode.read(input(lines([cc({})]), "projects/p/s-1.jsonl")).records).toHaveLength(1);
  });
});

describe("the walk", () => {
  it("marks a session file outside its harness's folders, and not one inside (finding 8)", async () => {
    const home = await tmp();
    const project = await tmp();
    const inside = join(home, ".claude", "projects", "-repo");
    mkdirSync(inside, { recursive: true });
    const text = lines([cc({})]);
    writeFileSync(join(inside, "s-1.jsonl"), text);
    writeFileSync(join(project, "s-1.jsonl"), text.replace("A prompt", "Another prompt"));
    const harness = { home, env: {} };
    const read = await readSources([inside, join(project, "s-1.jsonl")], project, { harness });
    expect(read.results.map((r) => [r.outside, r.source?.size])).toEqual([
      [false, Buffer.byteLength(text)],
      [true, Buffer.byteLength(text) + 6],
    ]);
    expect(read.results[0]?.source?.mtime).toMatch(/^\d{4}-\d\d-\d\dT/);
    // $CLAUDE_CONFIG_DIR moves Claude Code's folder.
    expect(harnessFolders({ home, env: { CLAUDE_CONFIG_DIR: project } })["claude-code"][0]).toBe(
      join(project, "projects"),
    );
  });

  it("streams a file from disk a line at a time: CRLF, a byte order mark and a torn last line (finding 7)", async () => {
    const d = await tmp();
    const file = join(d, "s-1.jsonl");
    const row = JSON.stringify(cc({}));
    // Lines longer than the 1 MiB chunk cross chunk boundaries.
    const big = JSON.stringify(
      cc({ uuid: "big", message: { role: "user", content: "x".repeat(3 << 20) } }),
    );
    writeFileSync(file, `﻿${row}\r\n${big}\r\n${row.slice(0, 30)}`);
    const parsed = jsonLinesOf({ path: "s-1.jsonl", file, size: 0, mtime: null, sha256: "" });
    const got = [...parsed.lines];
    expect(got.map((l) => l.line)).toEqual([1, 2]);
    expect(parsed.stats).toEqual({ skipped: 1, torn: true });
  });

  it("says what it passed over and why: set-aside transcripts, dot folders, a ZIP three levels deep (finding 7)", async () => {
    const d = await tmp();
    mkdirSync(join(d, "p", ".git"), { recursive: true });
    writeFileSync(join(d, "p", "s.orphaned-1-x.jsonl"), "{}\n");
    const zipOf = (name: string, bytes: Uint8Array) => {
      const data = deflateRawSync(bytes);
      const n = Buffer.from(name);
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(8, 8);
      local.writeUInt32LE(crc32(bytes), 14);
      local.writeUInt32LE(data.length, 18);
      local.writeUInt32LE(bytes.length, 22);
      local.writeUInt16LE(n.length, 26);
      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(8, 10);
      central.writeUInt32LE(crc32(bytes), 16);
      central.writeUInt32LE(data.length, 20);
      central.writeUInt32LE(bytes.length, 24);
      central.writeUInt16LE(n.length, 28);
      const end = Buffer.alloc(22);
      end.writeUInt32LE(0x06054b50, 0);
      end.writeUInt16LE(1, 8);
      end.writeUInt16LE(1, 10);
      end.writeUInt32LE(46 + n.length, 12);
      end.writeUInt32LE(30 + n.length + data.length, 16);
      return Buffer.concat([local, n, data, central, n, end]);
    };
    const deepest = zipOf("conversations.json", Buffer.from("[]"));
    const deep = zipOf("conversations-001.zip", deepest);
    writeFileSync(join(d, "p", "export.zip"), zipOf("conversations-000.zip", deep));
    const read = await readSources(["p"], d);
    expect(read.skipped.map((s) => s.reason)).toEqual([
      "a dot folder, which a walk does not enter",
      "a ZIP three levels deep, which is not opened; unpack it and name its conversations files",
      "a transcript Claude Code set aside (orphaned or superseded)",
    ]);
  });
});

// Card TW21: each reader on its synthetic fixture and on the shapes it must
// refuse (fails closed, naming what it saw); the JSONL reading lessons (a
// torn last line, CRLF, a byte order mark, lone surrogates and NUL); the ZIP
// reader on archives built here; the source walk; the source cache with
// core's span check; and the stage plan's filters. Every input is invented.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { checkSpan, dedupKey, parseIngestRef } from "@engram/core";
import { afterAll, describe, expect, it } from "vitest";
import {
  cachedRecord,
  cachedRecords,
  cacheFolder,
  cacheRecord,
  chatgptExport,
  claudeCode,
  claudeExport,
  claudeUserText,
  codex,
  codexFragment,
  type IngestRecord,
  jsonLines,
  pi,
  type Reader,
  readSources,
  readZip,
  type SourceInput,
  scanCounts,
  stagedKeys,
  stagePlan,
  textOf,
  UnknownFormatError,
  ZipError,
} from "../src/index.ts";

const SESSIONS = resolve(import.meta.dirname, "../../../fixtures/ingest/sessions");
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const input = (text: string | Uint8Array, path = "s-1.jsonl"): SourceInput => {
  const bytes = typeof text === "string" ? new TextEncoder().encode(text) : text;
  return { path, bytes, size: bytes.length, mtime: null, sha256: sha(bytes) };
};
/** A locator without the file's name a walk puts first. */
const loc = (l: string) => l.replace(/^file:[^/]*\//, "");
const lines = (rows: unknown[]) => `${rows.map((r) => JSON.stringify(r)).join("\n")}\n`;
const own = (records: IngestRecord[]) =>
  records.filter((r) => r.kind === "prompt" && r.author.typed).map((r) => r.text);
const refusal = (reader: Reader, i: SourceInput) => {
  try {
    reader.read(i);
  } catch (e) {
    expect(e).toBeInstanceOf(UnknownFormatError);
    return (e as Error).message;
  }
  throw new Error("not refused");
};

const dirs: string[] = [];
const tmp = async () => {
  const d = await mkdtemp(join(tmpdir(), "engram-ingest-"));
  dirs.push(d);
  return d;
};
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});

const cc = (extra: Record<string, unknown>) => ({
  parentUuid: null,
  isSidechain: false,
  userType: "external",
  cwd: "/synthetic",
  sessionId: "s-1",
  version: "2.1.0",
  uuid: `u-${Math.abs(JSON.stringify(extra).length)}`,
  timestamp: "2026-09-30T09:00:00.000Z",
  ...extra,
});

describe("claude-code", () => {
  it("keeps the person's typed prompts and gives every other entry its kind and locator", async () => {
    const r = (await readSources([join(SESSIONS, "claude-code")], ".")).results[0];
    expect(r?.reader).toBe("claude-code");
    expect(r?.version).toBe("2.1.0");
    const prompts = (r?.records ?? []).filter((x) => x.kind === "prompt");
    expect(prompts.map((p) => loc(p.locator))).toEqual([
      "line:3",
      "line:8",
      "line:9",
      "line:10",
      "line:11",
      "line:16",
      "line:17",
    ]);
    expect(prompts[2]?.text).toBe("I prefer small commits with one change each.");
    expect(prompts[2]?.ts).toBe("2026-09-30T09:07:00.000Z");
    expect(r?.records.find((x) => x.kind === "subagent")?.author.role).toBe("agent");
    expect(loc(r?.records.filter((x) => x.kind === "tool_call")[0]?.locator ?? "")).toBe(
      "line:4/block:2",
    );
  });

  it("tells a typed turn from what the harness put there", () => {
    expect(claudeUserText("<user-memory-input>Keep it short.</user-memory-input>")).toEqual({
      kind: "prompt",
      text: "Keep it short.",
      typed: true,
    });
    for (const t of [
      "<command-name>/review</command-name><command-args>the parser</command-args>",
      "<local-command-stdout>done</local-command-stdout>",
      "<bash-input>ls</bash-input>",
      "[Request interrupted by user for tool use]",
      "Warmup",
      "<system-reminder>only a reminder</system-reminder>",
      "<task-notification>agent finished</task-notification>",
    ])
      expect(claudeUserText(t).typed, t).toBe(false);
    expect(
      claudeUserText(
        "Fix the bug.\n<ide_selection>x = 1</ide_selection>\n<system-reminder>r</system-reminder>",
      ),
    ).toEqual({ kind: "prompt", text: "Fix the bug.", typed: true });
    expect(
      claudeUserText("This session is being continued from a previous conversation.").kind,
    ).toBe("summary");
  });

  it("reads a prompt in a subagent's transcript as the agent's", () => {
    const text = lines([
      cc({ type: "user", message: { role: "user", content: "Search for callers." } }),
    ]);
    const r = claudeCode.read(input(text, "projects/p/s-1/subagents/agent-1.jsonl"));
    expect(r.records[0]).toMatchObject({ kind: "subagent", author: { role: "agent" } });
  });

  it("refuses an unknown entry type, a version it was not checked against and an unknown user block", () => {
    const unknown = refusal(claudeCode, input(lines([cc({ type: "dream" })])));
    expect(unknown).toContain('unknown entry type "dream"');
    expect(unknown).toContain("Claude Code 2.1.0");
    const v3 = refusal(
      claudeCode,
      input(
        lines([cc({ type: "user", version: "3.0.0", message: { role: "user", content: "x" } })]),
      ),
    );
    expect(v3).toContain("Claude Code 3.0.0");
    const block = refusal(
      claudeCode,
      input(
        lines([cc({ type: "user", message: { role: "user", content: [{ type: "hologram" }] } })]),
      ),
    );
    expect(block).toContain('unknown type "hologram"');
  });

  it("skips a torn last line still being written, reads CRLF lines and a byte order mark", () => {
    const whole = JSON.stringify(
      cc({ type: "user", message: { role: "user", content: "First prompt here." } }),
    );
    const text = `﻿${whole}\r\n${whole.slice(0, 40)}`;
    const parsed = jsonLines(textOf(new TextEncoder().encode(text)));
    expect(parsed).toMatchObject({ skipped: 1, torn: true });
    const r = claudeCode.read(input(text));
    expect(own(r.records)).toEqual(["First prompt here."]);
    expect(r.skipped).toBe(1);
  });

  it("makes lone surrogates U+FFFD and drops NUL, and changes nothing else", () => {
    const r = claudeCode.read(
      input(
        lines([cc({ type: "user", message: { role: "user", content: "a\ud800b\u0000c  d" } })]),
      ),
    );
    expect(own(r.records)).toEqual(["a�bc  d"]);
  });
});

describe("codex", () => {
  const meta = (payload: Record<string, unknown> = {}) => ({
    timestamp: "2026-09-30T10:00:00.000Z",
    type: "session_meta",
    payload: { id: "t-1", cli_version: "0.64.0", ...payload },
  });

  it("takes prompts from user_message events and counts the response copies apart", async () => {
    const r = (await readSources([join(SESSIONS, "codex")], ".")).results[0];
    expect(r?.version).toBe("0.64.0");
    expect(own(r?.records ?? [])).toEqual([
      "Add a retry with backoff to the fetch helper, three attempts at most.",
      "Name retry helpers after the thing they retry, never retry1 or retry2.",
    ]);
    expect(r?.records.filter((x) => x.kind === "copy")).toHaveLength(1);
    expect(loc(r?.records.find((x) => x.kind === "instructions")?.locator ?? "")).toBe("line:2");
  });

  it("reads a paged thread's UserMessage items when it wrote no user_message event", () => {
    const text = lines([
      meta({ history_mode: "paginated" }),
      {
        timestamp: "2026-09-30T10:01:00.000Z",
        type: "event_msg",
        payload: {
          type: "item_completed",
          item: {
            type: "UserMessage",
            id: "i-1",
            content: [{ type: "text", text: "Paged prompt." }],
          },
        },
      },
    ]);
    expect(own(codex.read(input(text)).records)).toEqual(["Paged prompt."]);
  });

  it("reads the form before rust-v0.32.0, its injected messages apart", () => {
    const text = lines([
      { id: "t-0", timestamp: "2025-06-01T00:00:00.000Z", instructions: "Be a coder." },
      {
        type: "message",
        role: "user",
        content: [
          { type: "input_text", text: "<environment_context><cwd>/x</cwd></environment_context>" },
        ],
      },
      {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: "An old typed prompt." }],
      },
      { record_type: "state" },
      { type: "message", role: "assistant", content: [{ type: "output_text", text: "ok" }] },
    ]);
    const r = codex.read(input(text));
    expect(r.version).toBe("before rust-v0.32.0");
    expect(own(r.records)).toEqual(["An old typed prompt."]);
  });

  it("marks a user_message of a kind other than plain as injected", () => {
    const text = lines([
      meta(),
      {
        timestamp: "t",
        type: "event_msg",
        payload: {
          type: "user_message",
          message: "<user_instructions>x</user_instructions>",
          kind: "user_instructions",
        },
      },
    ]);
    expect(own(codex.read(input(text)).records)).toEqual([]);
  });

  it("matches Codex's injected fragments by both markers, ignoring case", () => {
    expect(codexFragment("  <ENVIRONMENT_CONTEXT>x</environment_context> ")).toBe("injected");
    expect(codexFragment("# AGENTS.md instructions for /x\n<INSTRUCTIONS>y</INSTRUCTIONS>")).toBe(
      "instructions",
    );
    expect(codexFragment("<environment_context> and then my own words")).toBeUndefined();
  });

  it("refuses an unknown line type and an unknown history mode", () => {
    expect(
      refusal(codex, input(lines([meta(), { timestamp: "t", type: "teleport", payload: {} }]))),
    ).toContain('unknown line type "teleport"');
    expect(refusal(codex, input(lines([meta({ history_mode: "streamed" })])))).toContain(
      'history_mode "streamed"',
    );
  });
});

describe("pi", () => {
  it("reads every branch's user messages, string and block", async () => {
    const r = (await readSources([join(SESSIONS, "pi")], ".")).results[0];
    expect(own(r?.records ?? [])).toEqual([
      "Prefer the existing logger over console output in new modules.",
      "Keep error messages in the imperative: say what to change.",
    ]);
    expect(loc(r?.records.find((x) => x.kind === "prompt")?.locator ?? "")).toBe("entry:e003");
  });

  it("reads Distill's fixture sessions, version 3, with the person's prompt in each", async () => {
    const d1 = resolve(SESSIONS, "../../sessions/d1");
    const read = await readSources([d1], ".", { format: "pi" });
    expect(read.results.length).toBe(50);
    for (const r of read.results) expect(own(r.records).length).toBeGreaterThan(0);
  });

  it("refuses an older version with advice and a newer one as unknown, and an unknown entry type", () => {
    const head = (version: number) => ({ type: "session", version, id: "p", timestamp: "t" });
    expect(refusal(pi, input(lines([head(2)])))).toContain("open the session in pi first");
    expect(refusal(pi, input(lines([head(4)])))).toContain("version 4");
    expect(
      refusal(
        pi,
        input(lines([head(3), { type: "teleport", id: "e1", parentId: null, timestamp: "t" }])),
      ),
    ).toContain('unknown entry type "teleport"');
  });
});

describe("chatgpt-export", () => {
  const conversation = (mapping: Record<string, unknown>) => [{ id: "c-1", mapping }];
  const node = (id: string, role: string, content: unknown, metadata = {}) => ({
    id,
    parent: null,
    message: { id, author: { role }, content, metadata, create_time: 1790758800 },
  });

  it("keeps typed text and multimodal prompts, not custom instructions or hidden messages", async () => {
    const r = (await readSources([join(SESSIONS, "chatgpt-export")], ".")).results[0];
    expect(own(r?.records ?? [])).toEqual([
      "Draft a short note asking the team to move the demo to Thursday.",
      "Summarise the action items from the whiteboard photo in three bullets.",
    ]);
    expect(loc(r?.records[0]?.locator ?? "")).toBe(
      "conversation:0198a3c2-5000-7000-8000-000000000001/message:m01",
    );
  });

  it("reads the older {conversations: [...]} wrapper and keeps a voice prompt apart", () => {
    const text = JSON.stringify({
      conversations: conversation({
        a: node("a", "user", {
          content_type: "multimodal_text",
          parts: [{ content_type: "audio_transcription", text: "Spoken words." }],
        }),
        b: node("b", "user", { content_type: "text", parts: ["Typed words."] }),
      }),
    });
    const r = chatgptExport.read(input(text, "conversations.json"));
    expect(own(r.records)).toEqual(["Typed words."]);
    expect(r.records.find((x) => x.kind === "voice")?.text).toBe("Spoken words.");
    expect(r.records[1]?.ts).toBe("2026-09-30T09:00:00.000Z");
  });

  it("refuses a conversation with no mapping, an unknown role and an unknown user content type", () => {
    expect(refusal(chatgptExport, input(JSON.stringify([{ id: "c", messages: [] }])))).toContain(
      "no mapping",
    );
    expect(
      refusal(chatgptExport, input(JSON.stringify(conversation({ a: node("a", "critic", {}) })))),
    ).toContain('role "critic"');
    expect(
      refusal(
        chatgptExport,
        input(
          JSON.stringify(conversation({ a: node("a", "user", { content_type: "telepathy" }) })),
        ),
      ),
    ).toContain('content type "telepathy"');
  });
});

describe("claude-export", () => {
  it("keeps the person's text blocks and text-only messages, not injected blocks or attachments", async () => {
    const r = (await readSources([join(SESSIONS, "claude-export")], ".")).results[0];
    expect(own(r?.records ?? [])).toEqual([
      "Keep my weekly status notes under two hundred words.",
      "Put blockers first in every status note.",
      "Sign the notes with my initials only.",
    ]);
    expect(r?.records.find((x) => x.kind === "attachment")?.text).toBe(
      "A pasted document someone else wrote.",
    );
  });

  it("refuses an unknown human block and an unknown sender", () => {
    const conv = (m: Record<string, unknown>) =>
      JSON.stringify([{ uuid: "c", chat_messages: [{ uuid: "m", ...m }] }]);
    expect(
      refusal(claudeExport, input(conv({ sender: "human", content: [{ type: "hologram" }] }))),
    ).toContain('unknown type "hologram"');
    expect(refusal(claudeExport, input(conv({ sender: "system", text: "x" })))).toContain(
      'sender "system"',
    );
  });
});

/** A ZIP archive of `files`, each deflated unless `stored`. */
function zip(
  files: { name: string; bytes: Uint8Array; stored?: boolean; badCrc?: boolean }[],
): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const data = f.stored ? Buffer.from(f.bytes) : deflateRawSync(f.bytes);
    const name = Buffer.from(f.name, "utf8");
    const crc = f.badCrc ? (crc32(f.bytes) ^ 1) >>> 0 : crc32(f.bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(f.stored ? 0 : 8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(f.bytes.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(f.stored ? 0 : 8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(f.bytes.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    centrals.push(central, name);
    offset += 30 + name.length + data.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

describe("export ZIPs", () => {
  const chatgpt = readFileSync(join(SESSIONS, "chatgpt-export/conversations.json"));
  const claude = readFileSync(join(SESSIONS, "claude-export/conversations.json"));

  it("reads an export's conversations files from a ZIP, and from a ZIP inside it", async () => {
    const d = await tmp();
    const inner = zip([{ name: "conversations.json", bytes: claude }]);
    writeFileSync(
      join(d, "export.zip"),
      zip([
        { name: "conversations.json", bytes: chatgpt },
        { name: "chat.html", bytes: Buffer.from("<html></html>"), stored: true },
        { name: "__MACOSX/._conversations.json", bytes: Buffer.from("x"), stored: true },
        { name: "conversations-000.zip", bytes: inner, stored: true },
      ]),
    );
    const read = await readSources(["export.zip"], d);
    expect(read.refused).toEqual([]);
    expect(read.results.map((r) => [r.reader, r.path])).toEqual([
      ["chatgpt-export", "export.zip!conversations.json"],
      ["claude-export", "export.zip!conversations-000.zip!conversations.json"],
    ]);
    // The source hash is the member's own bytes.
    expect(read.results[0]?.records[0]?.sha256).toBe(sha(chatgpt));
  });

  it("refuses a member that fails its CRC-32 and a file that is no ZIP", () => {
    expect(() =>
      readZip(zip([{ name: "conversations.json", bytes: chatgpt, badCrc: true }]), () => true),
    ).toThrow(ZipError);
    expect(() => readZip(Buffer.from("PK\u0003\u0004 not really"), () => true)).toThrow(
      /end of central directory/,
    );
  });
});

describe("the source walk", () => {
  it("skips set-aside transcripts and dot folders, reads the same bytes once, and refuses a missing path", async () => {
    const d = await tmp();
    const text = readFileSync(
      join(
        SESSIONS,
        "pi/--synthetic-repo--/2026-09-30T11-00-00-000Z_0198a3c2-4000-7000-8000-000000000001.jsonl",
      ),
    );
    mkdirSync(join(d, "p", ".hidden"), { recursive: true });
    writeFileSync(join(d, "p", "a.jsonl"), text);
    writeFileSync(join(d, "p", "copy.jsonl"), text);
    writeFileSync(join(d, "p", "s.jsonl.superseded-1"), text);
    writeFileSync(join(d, "p", "s.orphaned-1-x.jsonl"), text);
    writeFileSync(join(d, "p", ".hidden", "h.jsonl"), text);
    writeFileSync(join(d, "p", "notes.md"), "# not a source");
    const read = await readSources(["p", "missing"], d);
    expect(read.results.map((r) => r.path)).toEqual(["p/a.jsonl"]);
    expect(read.refused).toEqual([{ path: "missing", reason: "no such file or folder" }]);
  });

  it("narrows to one format, refusing the rest by name", async () => {
    const read = await readSources([join(SESSIONS, "pi"), join(SESSIONS, "codex")], ".", {
      format: "pi",
    });
    expect(read.results.map((r) => r.reader)).toEqual(["pi"]);
    expect(read.refused[0]?.reason).toContain("not in the pi format");
  });

  it("counts per source and kind without a record's text", async () => {
    const report = scanCounts(
      await readSources([SESSIONS], "."),
      { ids: [] },
      "2026-10-01T00:00:00.000Z",
    );
    expect(JSON.stringify(report)).not.toContain("parseRecord");
    expect(report.refused).toHaveLength(3);
  });
});

describe("the source cache and the span check", () => {
  it("keeps each staged record under the person's folder, which core's span check rereads", async () => {
    const d = await tmp();
    const root = join(d, ".engram", "ingest");
    const read = await readSources([join(SESSIONS, "claude-export")], ".");
    const plan = stagePlan(read, {
      identity: { ids: [] },
      batch: "b-1",
      at: "2026-10-01T00:00:00.000Z",
      minChars: 12,
      confidence: 0.7,
      already: new Set(),
      allowOutside: true,
    });
    for (const [i, row] of plan.rows.entries())
      cacheRecord(root, "person:dana", row.record, {
        item_id: `item-${i}`,
        batch: "b-1",
        file: row.file,
      });
    expect(cacheFolder(root, "person:dana")).toBe(join(root, "person%3Adana"));
    expect(cachedRecords(root, "person:dana")).toHaveLength(3);
    for (const row of plan.rows) {
      const ref = parseIngestRef(row.source.ref);
      expect(ref).toBeDefined();
      const cached = cachedRecord(root, "person:dana", ref?.sha256 ?? "", ref?.locator ?? "");
      expect(cached?.text).toBe(row.source.content);
      expect(checkSpan(row.source.content as string, cached as NonNullable<typeof cached>)).toEqual(
        {
          ok: true,
        },
      );
      // A model that changed one character is caught.
      expect(
        checkSpan(`${row.source.content as string}!`, cached as NonNullable<typeof cached>).ok,
      ).toBe(false);
    }
    expect(stagedKeys(root, "person:dana").size).toBe(3);
    expect(cachedRecords(root, "person:bob")).toEqual([]);
  });
});

// Card TW22: reading is async (a mail reader parses with postal-mime).
const stagePlanRead = await readSources([join(SESSIONS, "claude-code")], ".");

describe("the stage plan", () => {
  const read = stagePlanRead;
  const options = {
    identity: { ids: [] },
    batch: "b-1",
    at: "2026-10-01T00:00:00.000Z",
    minChars: 12,
    confidence: 0.7,
    already: new Set<string>(),
    allowOutside: true,
  };

  it("stages each own prompt once, long enough, as a semantic import candidate", () => {
    const plan = stagePlan(read, options);
    expect(plan.rows).toHaveLength(4);
    expect(plan.skipped).toEqual({
      short: 1,
      repeated: 1,
      already_staged: 0,
      before_since: 0,
      outside: 0,
      screened: { "secret/aws-access-key": 1 },
      received: 0,
    });
    expect(plan.rows[0]?.source).toMatchObject({
      class: "semantic",
      status: "candidate",
      provenance: { kind: "import" },
      valid_from: "2026-09-30T09:01:00.000Z",
      confidence: 0.7,
    });
  });

  it("leaves out what is older than since, and what an earlier stage wrote", () => {
    const since = stagePlan(read, { ...options, since: "2026-09-30T09:09:00.000Z" });
    expect(since.skipped.before_since).toBe(4);
  });

  it("compares since as an instant: a record at .000Z or .500Z of the second is kept (finding 5)", () => {
    const at = (ts: string) => ({
      results: [
        {
          reader: "pi" as const,
          version: "3",
          skipped: 0,
          path: "p.jsonl",
          records: [
            {
              source: "pi" as const,
              record_id: "e1",
              author: { role: "person" as const, id: null, typed: true },
              kind: "prompt" as const,
              ts,
              text: "A prompt typed within that second.",
              sha256: "a".repeat(64),
              locator: "file:p.jsonl/entry:e1",
            },
          ],
        },
      ],
      refused: [],
      skipped: [],
      bounded: [],
    });
    for (const ts of ["2026-09-30T09:01:00.000Z", "2026-09-30T09:01:00.500Z"])
      expect(
        stagePlan(at(ts), { ...options, since: "2026-09-30T09:01:00Z" }).rows,
        ts,
      ).toHaveLength(1);
    expect(
      stagePlan(at("2026-09-30T09:00:59.999Z"), { ...options, since: "2026-09-30T09:01:00Z" })
        .skipped.before_since,
    ).toBe(1);
    const first = stagePlan(read, options);
    const again = stagePlan(read, {
      ...options,
      already: new Set(first.rows.map((r) => dedupKey(r.record.text))),
    });
    expect(again.rows).toEqual([]);
    expect(again.skipped.already_staged).toBe(5);
  });
});

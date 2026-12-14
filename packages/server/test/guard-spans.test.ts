// A guard's five stage times as child spans of its decision span (card GV23;
// ADR 0043's export, off unless named, content-free). With the JSONL export
// on, one guard writes its read event's decision span and five stage spans,
// each a child of it, timed by the injected timer; no span holds the memory's
// content, the question, or a reason clause outside ADR 0043's templates.
// With the export off nothing is written. The OTLP sink sends the same six
// spans with the children's parent set, so a collector draws one tree.
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import {
  type DecisionSpan,
  DecisionSpanShape,
  exportedReason,
  GUARD_STAGES,
  loadPreset,
  migrate,
  openSqlite,
} from "@engram/core";
import { afterAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { exportConfig, jsonlSink, otlpSink, startExport } from "../src/export.ts";
import { workspaceOf } from "../src/workspace.ts";
import { id, itemFor, NOW, PORT } from "./helpers.ts";

const SECRET = "zebra-quartz-7731";
const QUESTION = `vault phrase ${SECRET}`;
const STEP = 1.5;

const dana = {
  id: "person:dana",
  level: "person" as const,
  memberships: ["person:dana"],
  source: "user" as const,
};

const dirs: string[] = [];
afterAll(async () => {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
});
async function temp() {
  const d = await mkdtemp(join(tmpdir(), "engram-gv23-spans-"));
  dirs.push(d);
  return d;
}

/**
 * An app over an in-memory log and the fake store whose timer moves by STEP
 * each time it is read, so every stage of a guard takes STEP; exporting to
 * `sinks` when given, else with no export at all (engram serve's default).
 */
function guardApp(sinks?: Parameters<typeof startExport>[1]) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  let t = 0;
  const workspace = workspaceOf({
    db,
    adapter: createFakeAdapter(),
    policy: loadPreset("medium"),
    newId: () => id(++n),
    timer: () => (t += STEP),
  });
  const errors: unknown[] = [];
  const decisions = sinks === undefined ? undefined : startExport(db, sinks, (e) => errors.push(e));
  const app = createApp(workspace, {
    port: PORT,
    now: () => NOW,
    onError: (e) => errors.push(e),
    ...(decisions === undefined ? {} : { decisions }),
  });
  const post = async (path: string, body: unknown) => {
    const response = await app.fetch(
      new Request(`http://127.0.0.1:${PORT}/api/v1${path}`, {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
      }),
    );
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
  return { db, post, decisions, errors };
}

/** One item holding the secret, then a guard asking for it. */
async function writeAndGuard(post: ReturnType<typeof guardApp>["post"]) {
  const w = await post("/items", {
    actor: dana,
    item: itemFor(1, { content: `the vault phrase is ${SECRET}` }),
  });
  expect(w.status).toBe(200);
  const g = await post("/guard", { actor: dana, question: QUESTION });
  expect(g.status).toBe(200);
  return String(g.body.decision_id);
}

/** Milliseconds between two span times, to the microsecond the times carry. */
function msBetween(from: string, to: string): number {
  const micros = (iso: string) => {
    const m = /^(.*)\.(\d+)Z$/.exec(iso);
    const whole = Date.parse(`${m?.[1] ?? iso.slice(0, -1)}Z`);
    const frac = (m?.[2] ?? "0").padEnd(6, "0").slice(0, 6);
    return whole * 1000 + Number(frac);
  };
  return (micros(to) - micros(from)) / 1000;
}

/** The ids, enums and names a span may carry as text; anything else must be a templated reason. */
const TEXT_KEYS = new Set([
  "gen_ai.operation.name",
  "engram.event.id",
  "engram.op",
  "engram.decision",
  "engram.policy_id",
  "engram.actor",
  "engram.scope.from",
  "engram.scope.to",
  "gen_ai.memory.record.id",
  "gen_ai.memory.store.id",
  "engram.item.class",
  "engram.item.status",
  "engram.item.provenance_kind",
  "engram.guard.stage",
  "error.type",
]);

describe("a guard's stage spans (card GV23)", () => {
  it("with the JSONL export on, one guard writes its decision span and five stage spans, children of it, timed by the injected timer", async () => {
    const file = join(await temp(), "spans.jsonl");
    const { post, errors } = guardApp([jsonlSink(file)]);
    const decisionId = await writeAndGuard(post);
    expect(errors).toEqual([]);
    const spans = readFileSync(file, "utf8")
      .trimEnd()
      .split("\n")
      .map((l) => DecisionSpanShape.parse(JSON.parse(l)));
    const ofGuard = spans.filter((s) => s.attributes["engram.event.id"] === decisionId);
    expect(ofGuard.map((s) => s.name)).toEqual([
      "search_memory",
      ...GUARD_STAGES.map((stage) => `engram.guard.${stage}`),
    ]);
    const [decision, ...stages] = ofGuard as [DecisionSpan, ...DecisionSpan[]];
    // The decision span is the event's, unchanged but for its end, and keeps
    // card GV1's attributes (card GV2's harness reads them).
    expect(decision.parent_span_id).toBeUndefined();
    expect(decision.start_time).toBe(NOW);
    for (const stage of GUARD_STAGES)
      expect(decision.attributes[`engram.guard.${stage}_ms`], stage).toBe(STEP);
    expect(stages).toHaveLength(5);
    let previous = decision.start_time;
    for (const [i, s] of stages.entries()) {
      const stage = GUARD_STAGES[i] as string;
      expect(s.trace_id, stage).toBe(decision.trace_id);
      expect(s.parent_span_id, stage).toBe(decision.span_id);
      expect(s.span_id, stage).not.toBe(decision.span_id);
      expect(s.kind).toBe("internal");
      expect(s.status).toBe("unset");
      expect(s.attributes["engram.guard.stage"]).toBe(stage);
      expect(s.attributes["engram.guard.stage_ms"]).toBe(STEP);
      // Each stage starts where the one before ended, and lasts its time.
      expect(msBetween(previous, s.start_time), stage).toBe(0);
      expect(msBetween(s.start_time, s.end_time), stage).toBeCloseTo(STEP, 6);
      // No stage span carries the decision span's stage attributes, so a
      // reader of those (card GV2's harness) never takes a child for a guard.
      expect(s.attributes["engram.guard.resolve_ms"]).toBeUndefined();
      previous = s.end_time;
    }
    // The decision span ends where its last stage does.
    expect(decision.end_time).toBe(previous);
    expect(new Set(stages.map((s) => s.span_id)).size).toBe(5);
  });

  it("the same guard always maps to the same span ids", async () => {
    const files = [join(await temp(), "a.jsonl"), join(await temp(), "b.jsonl")];
    for (const file of files) {
      const { post } = guardApp([jsonlSink(file)]);
      await writeAndGuard(post);
    }
    const [a, b] = files.map((f) => readFileSync(f, "utf8"));
    expect(a).toBe(b);
  });

  it("no span holds the content, the question, or a reason clause outside ADR 0043's templates", async () => {
    const file = join(await temp(), "spans.jsonl");
    const { post } = guardApp([jsonlSink(file)]);
    await writeAndGuard(post);
    const text = readFileSync(file, "utf8");
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain("vault");
    const spans = text
      .trimEnd()
      .split("\n")
      .map((l) => DecisionSpanShape.parse(JSON.parse(l)));
    for (const s of spans)
      for (const [key, value] of Object.entries(s.attributes)) {
        if (typeof value !== "string") continue;
        if (key === "engram.reason") {
          // Every clause the span kept is a template's, whole: re-exporting it changes nothing.
          const op = s.attributes["engram.op"] as Parameters<typeof exportedReason>[1];
          expect(exportedReason(value, op).text, `${s.name} ${key}`).toBe(value);
          expect(s.attributes["engram.reason.withheld"], s.name).toBe(0);
          continue;
        }
        expect(TEXT_KEYS.has(key), `${s.name} carries text under ${key}: ${value}`).toBe(true);
      }
  });

  it("with the export off, nothing is written, whatever OTEL_* says", async () => {
    const dir = await temp();
    const file = join(dir, "spans.jsonl");
    // engram serve's configuration with no flag and no ENGRAM_ variable: no sink.
    expect(exportConfig({}, { OTEL_EXPORTER_OTLP_ENDPOINT: "http://127.0.0.1:4318" }, dir)).toEqual(
      {},
    );
    const { post, errors } = guardApp();
    await writeAndGuard(post);
    expect(errors).toEqual([]);
    expect(existsSync(file)).toBe(false);
  });

  it("the OTLP sink sends the six spans, each stage's parent the decision span", async () => {
    const got: unknown[] = [];
    const server: Server = createServer((req: IncomingMessage, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        got.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        res.writeHead(200, { "content-type": "application/json" });
        res.end("{}");
      });
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const { port } = server.address() as AddressInfo;
      const { post, decisions, errors } = guardApp([
        otlpSink(`http://127.0.0.1:${port}/v1/traces`),
      ]);
      const decisionId = await writeAndGuard(post);
      await decisions?.close();
      expect(errors).toEqual([]);
      type Span = {
        traceId: string;
        spanId: string;
        parentSpanId?: string;
        name: string;
        startTimeUnixNano: string;
        endTimeUnixNano: string;
      };
      const spans = (got as { resourceSpans: { scopeSpans: { spans: Span[] }[] }[] }[]).flatMap(
        (b) => b.resourceSpans.flatMap((r) => r.scopeSpans.flatMap((s) => s.spans)),
      );
      const hex = decisionId.replaceAll("-", "");
      const tree = spans.filter((s) => s.traceId === hex);
      expect(tree.map((s) => s.name)).toEqual([
        "search_memory",
        ...GUARD_STAGES.map((stage) => `engram.guard.${stage}`),
      ]);
      const [root, ...children] = tree as [Span, ...Span[]];
      expect(root.spanId).toBe(hex.slice(16));
      expect(root.parentSpanId ?? "").toBe("");
      for (const c of children) {
        expect(c.parentSpanId).toBe(root.spanId);
        // Nanosecond times, so a stage of 1.5 ms is sent as 1,500,000 ns.
        expect(BigInt(c.endTimeUnixNano) - BigInt(c.startTimeUnixNano)).toBe(1_500_000n);
      }
    } finally {
      await new Promise<void>((done) => server.close(() => done()));
    }
  });
});

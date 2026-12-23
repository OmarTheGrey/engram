// A guard's five stage times as child spans of its decision span (card GV23;
// ADR 0043's export, off unless named, content-free). With the JSONL export
// on, one guard writes its read event's decision span and five stage spans,
// each a child of it, timed by the injected timer; no span holds the memory's
// content, the question, or a reason clause outside ADR 0043's templates.
// With the export off nothing is written. The OTLP sink sends the same six
// spans with the children's parent set, so a collector draws one tree.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Adapter, createFakeAdapter } from "@engram/adapters";
import {
  type DecisionSpan,
  DecisionSpanShape,
  exportedReason,
  GUARD_STAGES,
  guardSpanAttributes,
  loadPreset,
  migrate,
  openSqlite,
  stageSpanIds,
  withGuardStages,
} from "@engram/core";
import { afterAll, describe, expect, it, vi } from "vitest";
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
function guardApp(
  sinks?: Parameters<typeof startExport>[1],
  adapter: Adapter = createFakeAdapter(),
) {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  let t = 0;
  const workspace = workspaceOf({
    db,
    adapter,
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

/**
 * One item holding the secret, then a guard asking for it; then a turn of
 * the event loop, in which the app's deferred export flush runs (card GV23's
 * fix pass: the export is flushed after the answer, never before it).
 */
async function writeAndGuard(post: ReturnType<typeof guardApp>["post"], turn = true) {
  const w = await post("/items", {
    actor: dana,
    item: itemFor(1, { content: `the vault phrase is ${SECRET}` }),
  });
  expect(w.status).toBe(200);
  const g = await post("/guard", { actor: dana, question: QUESTION });
  expect(g.status).toBe(200);
  if (turn) await nextTurn();
  return String(g.body.decision_id);
}

/** One turn of the event loop: every flush scheduled before it has run. */
const nextTurn = () => new Promise<void>((done) => setImmediate(done));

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
    // The decision span is the event's, unchanged but for its times, written
    // to the microsecond as its children's are (card GV23's fix pass: one
    // format for the six), and keeps card GV1's attributes (card GV2's
    // harness reads them).
    expect(decision.parent_span_id).toBeUndefined();
    expect(NOW).toBe("2026-10-29T12:00:00.000Z");
    expect(decision.start_time).toBe("2026-10-29T12:00:00.000000Z");
    for (const s of ofGuard) {
      expect(s.start_time, s.name).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/);
      expect(s.end_time, s.name).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/);
    }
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

  it("the export is flushed after the answer has been returned, in the log's order", async () => {
    let returned = false;
    const seen: { returned: boolean; names: string[] }[] = [];
    const sink = {
      label: "test",
      send(spans: readonly DecisionSpan[]) {
        seen.push({ returned, names: spans.map((s) => s.name) });
      },
      close: async () => undefined,
    };
    const { post } = guardApp([sink]);
    await post("/items", { actor: dana, item: itemFor(1, { content: "x" }) });
    const g = post("/guard", { actor: dana, question: "x" });
    await g;
    returned = true;
    await nextTurn();
    // Two requests, two flushes, each after its answer came back; nothing in the request.
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.at(-1)?.returned).toBe(true);
    expect(seen.flatMap((s) => s.names)).toEqual([
      "upsert_memory",
      "search_memory",
      ...GUARD_STAGES.map((stage) => `engram.guard.${stage}`),
    ]);
  });

  it("the deferred flush writes the same bytes as a flush in each request, under an injected clock", async () => {
    const deferred = join(await temp(), "deferred.jsonl");
    const each = join(await temp(), "each.jsonl");
    const a = guardApp([jsonlSink(deferred)]);
    await writeAndGuard(a.post);
    await a.post("/guard", { actor: dana, question: "another" });
    await nextTurn();
    const b = guardApp([jsonlSink(each)]);
    await writeAndGuard(b.post, false);
    b.decisions?.flush();
    await b.post("/guard", { actor: dana, question: "another" });
    b.decisions?.flush();
    expect(readFileSync(deferred, "utf8")).toBe(readFileSync(each, "utf8"));
    expect(readFileSync(deferred, "utf8").trimEnd().split("\n")).toHaveLength(1 + 6 + 6);
  });

  it("a clean shutdown loses no span: close flushes what is pending, once", async () => {
    const file = join(await temp(), "spans.jsonl");
    const { post, decisions } = guardApp([jsonlSink(file)]);
    // No turn of the event loop: the deferred flush has not run yet.
    await writeAndGuard(post, false);
    await decisions?.close();
    const lines = () => readFileSync(file, "utf8").trimEnd().split("\n");
    expect(lines()).toHaveLength(1 + 6);
    // The flush close ran was the pending one: a later turn writes nothing more.
    await nextTurn();
    expect(lines()).toHaveLength(1 + 6);
  });

  it("card GV49: two guards answered in the same turn share one deferred flush, each span annotated with its own stage times", async () => {
    const flushes: string[][] = [];
    const spans: DecisionSpan[] = [];
    const sink = {
      label: "test",
      send(sent: readonly DecisionSpan[]) {
        flushes.push(sent.map((s) => s.name));
        spans.push(...sent);
      },
      close: async () => undefined,
    };
    const { post } = guardApp([sink]);
    await post("/items", { actor: dana, item: itemFor(1, { content: "alpha beta" }) });
    await nextTurn();
    flushes.length = 0;
    spans.length = 0;
    // Both requests run to their answers before the loop turns.
    const [a, b] = await Promise.all([
      post("/guard", { actor: dana, question: "alpha" }),
      post("/guard", { actor: dana, question: "beta" }),
    ]);
    expect(flushes).toEqual([]);
    await nextTurn();
    // One flush, in the log's order, each guard's decision span followed by its five stages.
    expect(flushes).toHaveLength(1);
    const ids = [String(a.body.decision_id), String(b.body.decision_id)];
    expect(spans.map((s) => [s.name, s.attributes["engram.event.id"]])).toEqual(
      ids.flatMap((eventId) => [
        ["search_memory", eventId],
        ...GUARD_STAGES.map((stage) => [`engram.guard.${stage}`, eventId]),
      ]),
    );
    for (const eventId of ids) {
      const decision = spans.find(
        (s) => s.name === "search_memory" && s.attributes["engram.event.id"] === eventId,
      );
      // The two guards read one shared timer while interleaved, so a stage
      // may take several steps; each span still carries all five of its own.
      for (const stage of GUARD_STAGES) {
        const ms = decision?.attributes[`engram.guard.${stage}_ms`];
        expect(typeof ms, `${eventId} ${stage}`).toBe("number");
        expect((ms as number) % STEP, `${eventId} ${stage}`).toBe(0);
      }
    }
    // Nothing left over: a later turn sends nothing.
    await nextTurn();
    expect(flushes).toHaveLength(1);
  });

  it("card GV49: a flush another request left pending, run while a guard waits on its store search, never sends the guard's span without its stage times", async () => {
    // A store whose search answers a turn later, so the flush the write's
    // answer scheduled runs in the middle of the guard. The guard's event is
    // appended, and annotated, in one synchronous step after the search
    // (filteredRead's transaction, then the route): no flush runs between.
    const inner = createFakeAdapter();
    const slow: Adapter = {
      ...inner,
      search: async (query, scopes) => {
        await nextTurn();
        return (inner.search as NonNullable<Adapter["search"]>)(query, scopes);
      },
    };
    const flushes: DecisionSpan[][] = [];
    const sink = {
      label: "test",
      send(sent: readonly DecisionSpan[]) {
        flushes.push([...sent]);
      },
      close: async () => undefined,
    };
    const { post } = guardApp([sink], slow);
    const write = post("/items", { actor: dana, item: itemFor(1, { content: "alpha" }) });
    await write;
    // The write's flush is pending; the guard starts before it runs.
    const g = await post("/guard", { actor: dana, question: "alpha" });
    await nextTurn();
    expect(flushes.length).toBe(2);
    expect(flushes[0]?.map((s) => s.name)).toEqual(["upsert_memory"]);
    const decision = flushes[1]?.[0];
    expect(decision?.attributes["engram.event.id"]).toBe(g.body.decision_id);
    for (const stage of GUARD_STAGES)
      expect(decision?.attributes[`engram.guard.${stage}_ms`], stage).toBe(STEP);
    expect(flushes[1]).toHaveLength(6);
  });

  it("derives the five stage span ids from one hash of the event id, and parses the start once", () => {
    const eventId = id(7);
    const hex = createHash("sha512").update(`${eventId}/guard-stages`).digest("hex");
    expect(stageSpanIds(eventId)).toEqual(
      [0, 1, 2, 3, 4].map((i) => hex.slice(i * 16, i * 16 + 16)),
    );
    const trace = eventId.replaceAll("-", "");
    const timed: DecisionSpan = {
      name: "search_memory",
      kind: "internal",
      trace_id: trace,
      span_id: trace.slice(16),
      start_time: NOW,
      end_time: NOW,
      status: "unset",
      attributes: {
        "engram.event.id": eventId,
        ...guardSpanAttributes({ resolve: 0.25, fetch: 1.5, filter: 0.125, rank: 0.5, record: 3 }),
      },
    };
    const parse = vi.spyOn(Date, "parse");
    const iso = vi.spyOn(Date.prototype, "toISOString");
    try {
      const out = withGuardStages(timed);
      expect(out.map((s) => s.span_id).slice(1)).toEqual(stageSpanIds(eventId));
      // One parse of the start; one Date built for the second all six times share.
      expect(parse).toHaveBeenCalledTimes(1);
      expect(iso).toHaveBeenCalledTimes(1);
      expect(out.map((s) => [s.start_time, s.end_time])).toEqual([
        ["2026-10-29T12:00:00.000000Z", "2026-10-29T12:00:00.005375Z"],
        ["2026-10-29T12:00:00.000000Z", "2026-10-29T12:00:00.000250Z"],
        ["2026-10-29T12:00:00.000250Z", "2026-10-29T12:00:00.001750Z"],
        ["2026-10-29T12:00:00.001750Z", "2026-10-29T12:00:00.001875Z"],
        ["2026-10-29T12:00:00.001875Z", "2026-10-29T12:00:00.002375Z"],
        ["2026-10-29T12:00:00.002375Z", "2026-10-29T12:00:00.005375Z"],
      ]);
    } finally {
      parse.mockRestore();
      iso.mockRestore();
    }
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

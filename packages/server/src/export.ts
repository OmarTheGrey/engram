// Decision export (card E8.13, ADR 0043, proposed): every event appended to
// the log after the export starts, mapped by core's decisionSpan, sent to the
// sinks configured. Two sinks, both off unless named: a JSONL file (one span
// a line) and OTLP over HTTP (JSON encoding) to a collector. No webhook. The
// standard OTEL_* variables never turn an export on; once one is on, the
// OTLP exporter reads its headers and certificates from them, as any OTel
// exporter does. The spans carry no memory content (core's mapping and its
// content-free test); what does leave is listed in ADR 0043.
import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import {
  type Db,
  type DecisionSpan,
  decisionSpan,
  eventsAfter,
  lastSeq,
  withGuardStages,
} from "@engram/core";
import { UsageError } from "./workspace.ts";

/** Names an OTLP traces endpoint when --otlp is not given, such as http://127.0.0.1:4318/v1/traces. */
export const OTLP_URL_ENV = "ENGRAM_OTLP_URL";
/** Names a JSONL file when --export-jsonl is not given. */
export const EXPORT_JSONL_ENV = "ENGRAM_EXPORT_JSONL";
/** How long one OTLP export may take before it is abandoned and reported. */
export const OTLP_TIMEOUT_MS = 5000;

/** Where decisions go: none of either unless the flag or its variable names one. */
export interface ExportConfig {
  /** The OTLP/HTTP traces endpoint, http or https. */
  otlp?: string;
  /** The JSONL file, absolute. */
  jsonl?: string;
}

/** A place spans go. `send` never throws for a remote failure; it reports it. */
export interface DecisionSink {
  readonly label: string;
  send(spans: readonly DecisionSpan[]): void;
  /** Sends what is pending and stops. */
  close(): Promise<void>;
}

/**
 * The export: `flush` sends what the log gained since the last flush, now;
 * `later` asks for that flush after the current turn, so the app's answer
 * leaves first (card GV23's fix pass); `close` sends what is pending, then
 * stops the sinks.
 */
export interface DecisionExport {
  readonly sinks: readonly DecisionSink[];
  flush(): void;
  /**
   * Schedules one flush after the current turn of the event loop (after the
   * answers built in it have been handed to their sockets); calls in the same
   * turn share it. Ordered: a flush sends events in the log's order, by its
   * cursor, whenever it runs.
   */
  later(): void;
  /** Flushes anything `later` left pending, then stops the sinks. No span pending is lost. */
  close(): Promise<void>;
  /**
   * Adds attributes to the span of the event `eventId` when it is flushed
   * (card GV1's fix pass: a guard's stage timings, the operator's alone).
   * Never lost to another request's flush (card GV49): the guard appends its
   * event in one synchronous transaction and the route annotates it before
   * its promise chain yields to the loop, while a flush runs only in a later
   * turn (`later`) or at `close`, never inside a microtask. A caller that
   * flushes inside a request (`flush`) must annotate before it.
   */
  annotate(eventId: string, attributes: Readonly<Record<string, number>>): void;
  /** Sends one span that no event maps to (a failed background adoption pass). */
  note(span: DecisionSpan): void;
}

/**
 * The span of a background adoption pass that failed (card GV1's fix pass,
 * finding 7): no event records it, so the export says it. It carries the
 * store's adapter name, the owner's scope, the error's class and the count
 * of failed passes so far, never the error's message (a path, a record).
 */
export function adoptionFailureSpan(failure: {
  at: string;
  store: string;
  scope: string;
  error: unknown;
  failures: number;
}): DecisionSpan {
  const hex = randomBytes(16).toString("hex");
  return {
    name: "engram.adoption.failed",
    kind: "internal",
    trace_id: hex,
    span_id: hex.slice(16),
    start_time: failure.at,
    end_time: failure.at,
    status: "error",
    attributes: {
      "engram.adoption.failures": failure.failures,
      "engram.adoption.scope": failure.scope,
      "engram.op": "adoption",
      "error.type": failure.error instanceof Error ? failure.error.name : "unknown",
      "gen_ai.memory.store.id": failure.store,
      "gen_ai.operation.name": "engram.adoption",
    },
  };
}

/**
 * What a long-running surface prints of the records its background adoption
 * finds refused (AdoptionOptions.onRefused; card GV54, item 20): the counts by
 * rule and where the store's owner reads the rest.
 */
export function adoptionRefusedReporter(options: {
  label: string;
  err: (text: string) => void;
}): (words: string | undefined) => void {
  return (words) =>
    options.err(
      words === undefined
        ? `${options.label}: no record of the memory store is refused any more\n`
        : `${options.label}: ${words}; a read by the store's owner names them and why\n`,
    );
}

/**
 * What a long-running surface (engram serve, engram mcp) does with a failed
 * background adoption pass (card GV1's fix pass, finding 7): prints it on
 * the surface's error stream with how many have failed, and, when the
 * decision export is on, sends adoptionFailureSpan. The loop counts it in
 * its own stats() either way.
 */
export function adoptionFailureReporter(options: {
  /** The surface's name, as its lines start: `engram serve`. */
  label: string;
  err: (text: string) => void;
  now: () => string;
  /** The export, once it is open; undefined when none is configured. */
  decisions: () => DecisionExport | undefined;
  store: () => { name: string; scope: string } | null | undefined;
  failures: () => number;
}): (e: unknown) => void {
  return (e) => {
    const failures = options.failures();
    options.err(
      `${options.label}: background adoption failed (${failures} so far): ${e instanceof Error ? e.message : String(e)}\n`,
    );
    const store = options.store();
    if (store === null || store === undefined) return;
    options.decisions()?.note(
      adoptionFailureSpan({
        at: options.now(),
        store: store.name,
        scope: store.scope,
        error: e,
        failures,
      }),
    );
  };
}

/**
 * The export configuration from the flags, else the variables; empty when
 * neither names a sink, which is the default. A bad URL is a UsageError.
 */
export function exportConfig(
  flags: { otlp?: string | undefined; "export-jsonl"?: string | undefined },
  env: Readonly<Record<string, string | undefined>>,
  cwd: string,
): ExportConfig {
  const config: ExportConfig = {};
  const otlp = flags.otlp ?? (env[OTLP_URL_ENV] || undefined);
  if (otlp !== undefined) {
    let url: URL;
    try {
      url = new URL(otlp);
    } catch {
      throw new UsageError(`--otlp ${otlp} is not a URL such as http://127.0.0.1:4318/v1/traces`);
    }
    if (url.protocol !== "http:" && url.protocol !== "https:")
      throw new UsageError(`--otlp ${otlp}: OTLP over HTTP takes an http or https URL`);
    config.otlp = url.href;
  }
  const jsonl = flags["export-jsonl"] ?? (env[EXPORT_JSONL_ENV] || undefined);
  if (jsonl !== undefined) config.jsonl = isAbsolute(jsonl) ? jsonl : resolve(cwd, jsonl);
  return config;
}

/** True when the configuration names any sink. */
export const exportsAnything = (config: ExportConfig) =>
  config.otlp !== undefined || config.jsonl !== undefined;

/** Appends one JSON span a line; the file is created owner-only where the system allows. */
export function jsonlSink(path: string): DecisionSink {
  return {
    label: `jsonl ${path}`,
    send(spans) {
      if (spans.length === 0) return;
      appendFileSync(path, spans.map((s) => `${JSON.stringify(s)}\n`).join(""), {
        encoding: "utf8",
        mode: 0o600,
      });
    },
    close: async () => undefined,
  };
}

/**
 * Sends spans to an OTLP/HTTP traces endpoint (./otlp.ts, which says how). The
 * OpenTelemetry SDK is loaded from here on (card GV59c): spans sent meanwhile
 * are kept and go out in their order once it is there, and `close` waits for
 * it, so none is lost. What fails goes to `onError`. When the SDK cannot be
 * loaded nothing is kept from then on: each batch that goes nowhere is said.
 */
export function otlpSink(
  url: string,
  onError: (e: unknown) => void = () => undefined,
  /** Loads the SDK; replaced only by the test of one that cannot be loaded. */
  load: () => Promise<Pick<typeof import("./otlp.ts"), "openTelemetrySink">> = () =>
    import("./otlp.ts"),
): DecisionSink {
  let kept: DecisionSpan[] = [];
  let sink: DecisionSink | undefined;
  let failed: { e: unknown } | undefined;
  const loaded = load().then(
    ({ openTelemetrySink }) => {
      try {
        const opened = openTelemetrySink(url, onError);
        const waiting = kept;
        kept = [];
        sink = opened;
        opened.send(waiting);
      } catch (e) {
        if (sink === undefined) failed = { e };
        onError(e);
      }
    },
    (e: unknown) => {
      failed = { e };
      kept = [];
      onError(e);
    },
  );
  return {
    label: `otlp ${url}`,
    send(spans) {
      if (sink !== undefined) sink.send(spans);
      else if (failed === undefined) kept.push(...spans);
      else if (spans.length > 0) onError(failed.e);
    },
    async close() {
      await loaded;
      await sink?.close();
    },
  };
}

/** The sinks a configuration names, JSONL first. */
export function openSinks(config: ExportConfig, onError?: (e: unknown) => void): DecisionSink[] {
  const sinks: DecisionSink[] = [];
  if (config.jsonl !== undefined) sinks.push(jsonlSink(config.jsonl));
  if (config.otlp !== undefined) sinks.push(otlpSink(config.otlp, onError));
  return sinks;
}

/**
 * Starts an export over `db` at the log's head: only events appended after
 * this call are sent, whichever handle of the log appended them. A sink
 * that throws (a JSONL file that cannot be written) goes to `onError` and
 * the others still get the spans.
 */
export function startExport(
  db: Db,
  sinks: readonly DecisionSink[],
  onError: (e: unknown) => void = () => undefined,
): DecisionExport {
  let cursor = lastSeq(db);
  const extra = new Map<string, Readonly<Record<string, number>>>();
  const send = (spans: readonly DecisionSpan[]) => {
    for (const sink of sinks) {
      try {
        sink.send(spans);
      } catch (e) {
        onError(e);
      }
    }
  };
  /** A span with an event's annotations merged in, its attributes kept in name order. */
  const annotated = (span: DecisionSpan): DecisionSpan => {
    const more = extra.get(String(span.attributes["engram.event.id"]));
    if (more === undefined) return span;
    extra.delete(String(span.attributes["engram.event.id"]));
    const attributes = Object.fromEntries(
      Object.entries({ ...span.attributes, ...more }).sort(([x], [y]) =>
        x < y ? -1 : x > y ? 1 : 0,
      ),
    );
    return { ...span, attributes };
  };
  // The flush `later` scheduled, until it runs; flush cancels it, having done its work.
  let pending: ReturnType<typeof setImmediate> | undefined;
  const flush = () => {
    if (pending !== undefined) {
      clearImmediate(pending);
      pending = undefined;
    }
    const events = eventsAfter(db, cursor);
    if (events.length === 0) return;
    cursor = (events.at(-1) as (typeof events)[number]).seq;
    // A guard's span is followed by its five stage spans (card GV23).
    send(events.map(decisionSpan).map(annotated).flatMap(withGuardStages));
    // An annotation whose event was not in this flush is dropped, never held.
    extra.clear();
  };
  return {
    sinks,
    annotate(eventId, attributes) {
      extra.set(eventId, attributes);
    },
    note(span) {
      send([span]);
    },
    flush,
    later() {
      if (pending !== undefined) return;
      pending = setImmediate(() => {
        pending = undefined;
        try {
          flush();
        } catch (e) {
          onError(e);
        }
      });
    },
    async close() {
      // A flush `later` left pending runs now, before the sinks stop (a clean
      // shutdown loses no span); with none pending the log is not read again.
      if (pending !== undefined) {
        try {
          flush();
        } catch (e) {
          onError(e);
        }
      }
      await Promise.all(sinks.map((s) => s.close().catch(onError)));
    },
  };
}

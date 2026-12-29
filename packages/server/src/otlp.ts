// The OTLP sink of the decision export (card E8.13, ADR 0043) on the
// OpenTelemetry SDK. Out of export.ts since card GV59c, which imports it when
// an endpoint is named: the SDK is some 270 files that every command loaded
// and few use.
import { GENAI_SEMCONV } from "@engram/core";
import {
  type HrTime,
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  TraceFlags,
  trace,
} from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import {
  type IdGenerator,
  SimpleSpanProcessor,
  type SpanExporter,
  TracerProvider,
} from "@opentelemetry/sdk-trace";
import { type DecisionSink, OTLP_TIMEOUT_MS } from "./export.ts";

/**
 * A span time as OpenTelemetry's HrTime, seconds and nanoseconds, keeping
 * the microseconds a guard's stage span carries (card GV23), which a Date
 * would cut to the millisecond.
 */
export function hrTimeOf(iso: string): HrTime {
  const m = /^(.*?)(?:\.(\d{1,9}))?Z$/.exec(iso);
  const seconds = Math.floor(Date.parse(`${m?.[1] ?? iso.slice(0, -1)}Z`) / 1000);
  return [seconds, Number((m?.[2] ?? "").padEnd(9, "0"))];
}

/**
 * Sends spans to an OTLP/HTTP traces endpoint through the OpenTelemetry SDK:
 * one span per decision, ids, times, status and attributes as decisionSpan
 * gives them, the resource `service.name` engram and nothing else (no host,
 * process or command line), each exported as it ends. A failed export goes
 * to `onError`, never to the caller.
 */
export function openTelemetrySink(url: string, onError: (e: unknown) => void): DecisionSink {
  // The ids of the next span, set just before it starts: startSpan asks for
  // the trace id and then the span id, synchronously.
  let next: { trace: string; span: string } | undefined;
  const ids: IdGenerator = {
    generateTraceId: () => next?.trace ?? "0".repeat(32),
    generateSpanId: () => next?.span ?? "0".repeat(16),
  };
  const inner = new OTLPTraceExporter({ url, timeoutMillis: OTLP_TIMEOUT_MS });
  const reporting: SpanExporter = {
    export(spans, done) {
      inner.export(spans, (result) => {
        // ExportResultCode.SUCCESS is 0.
        if (result.code !== 0) onError(result.error ?? new Error(`OTLP export to ${url} failed`));
        done(result);
      });
    },
    shutdown: () => inner.shutdown(),
    forceFlush: () => inner.forceFlush(),
  };
  const provider = new TracerProvider({
    resource: resourceFromAttributes({ "service.name": "engram" }),
    idGenerator: ids,
    spanProcessors: [new SimpleSpanProcessor({ exporter: reporting })],
  });
  const tracer = provider.getTracer("engram", undefined, {
    schemaUrl: `https://opentelemetry.io/schemas/${GENAI_SEMCONV.semconv.slice(1)}`,
  });
  return {
    label: `otlp ${url}`,
    send(spans) {
      for (const s of spans) {
        next = { trace: s.trace_id, span: s.span_id };
        // A stage span (card GV23) starts under its decision span: the SDK
        // takes the trace from the parent and asks only for the span id.
        const parent =
          s.parent_span_id === undefined
            ? ROOT_CONTEXT
            : trace.setSpanContext(ROOT_CONTEXT, {
                traceId: s.trace_id,
                spanId: s.parent_span_id,
                traceFlags: TraceFlags.SAMPLED,
              });
        const span = tracer.startSpan(
          s.name,
          { kind: SpanKind.INTERNAL, startTime: hrTimeOf(s.start_time), attributes: s.attributes },
          parent,
        );
        next = undefined;
        if (s.status === "error") span.setStatus({ code: SpanStatusCode.ERROR });
        span.end(hrTimeOf(s.end_time));
      }
    },
    close: () => provider.shutdown(),
  };
}

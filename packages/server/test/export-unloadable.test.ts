// The decision export when the OpenTelemetry SDK cannot be loaded (card
// GV59c's review): every batch that goes nowhere is said, and none is kept for later.
import type { DecisionSpan } from "@engram/core";
import { expect, it } from "vitest";
import { type DecisionSink, otlpSink } from "../src/export.ts";

const span = (n: number) => ({ name: String(n) }) as unknown as DecisionSpan;

it("says each batch it could not send, once the loading failed", async () => {
  const errors: string[] = [];
  let fail: (e: Error) => void = () => undefined;
  const sink = otlpSink(
    "http://127.0.0.1:1/v1/traces",
    (e) => errors.push((e as Error).message),
    () => new Promise((_done, no) => (fail = no)),
  );
  sink.send([span(1)]);
  expect(errors).toEqual([]);
  fail(new Error("no such module"));
  await new Promise((next) => setImmediate(next));
  expect(errors).toEqual(["no such module"]);
  for (let i = 0; i < 50; i++) sink.send([span(i)]);
  sink.send([]);
  expect(errors).toHaveLength(51);
  await sink.close();
});

it("sends in their order those that came while it was loading", async () => {
  const sent: string[] = [];
  const opened: DecisionSink = {
    label: "x",
    send: (spans) => void sent.push(...spans.map((s) => s.name)),
    close: async () => void sent.push("closed"),
  };
  let ready: (m: { openTelemetrySink: () => DecisionSink }) => void = () => undefined;
  const sink = otlpSink(
    "http://127.0.0.1:1/",
    undefined,
    () => new Promise((done) => (ready = done)),
  );
  sink.send([span(1), span(2)]);
  sink.send([span(3)]);
  const closing = sink.close();
  ready({ openTelemetrySink: () => opened });
  await closing;
  expect(sent).toEqual(["1", "2", "3", "closed"]);
});

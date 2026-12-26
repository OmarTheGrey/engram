// The one way out (card GV36's recheck). Every body and header the gateway
// sends is made here and nowhere else (test/out.test.ts reads the sources to
// hold it), from values, never from an upstream's own text: a value is written
// as JSON with the upstream's key taken out of its every string, names
// included, and with each character a client could take for a line end
// escaped. So nothing an upstream sends, whatever part of a reply it is in,
// reaches a caller past the redactor or as a line the gateway did not write,
// and a filter that forgets either cannot leak: it has no text to give.
import type { FieldRedactor, Redactor } from "./redact.ts";

/** What a reply's filter sends down a stream: a chunk, a sign that the reply still comes, or its end. */
export type OutEvent = { chunk: Readonly<Record<string, unknown>> } | "waiting" | "done";

export type Headers = Readonly<Record<string, string>>;

export interface Exit {
  /** A value as one JSON body. */
  json(value: unknown, init?: { status?: number; headers?: Headers }): Response;
  /** A stream of events, each made when the caller asks for it. */
  events(
    gen: AsyncGenerator<OutEvent, void, undefined>,
    init: {
      headers: Headers;
      /** Ended when the caller leaves or the stream fails. */
      gone: AbortController;
      onError?: ((error: unknown) => void) | undefined;
    },
  ): Response;
}

/** Characters some clients end a line at that JSON text may hold raw; it writes every one below a space escaped. */
const OTHER_LINE_ENDS = /[\u0085\u2028\u2029]/g;

/** `value` as JSON text with no line end of any kind in it, and the key in none of its strings. */
export const jsonText = (value: unknown, redactor: Redactor): string =>
  JSON.stringify(redactor.value(value)).replace(
    OTHER_LINE_ENDS,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

/** An event as it is written: a comment, which every client skips, says only that the reply still comes. */
export function eventText(event: OutEvent, redactor: Redactor): string {
  if (event === "waiting") return ": waiting\n\n";
  if (event === "done") return "data: [DONE]\n\n";
  return `data: ${jsonText(event.chunk, redactor)}\n\n`;
}

export function exit(redactor: Redactor): Exit {
  const clean = (headers: Headers = {}) =>
    Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, redactor.text(v)]));
  return {
    json: (value, { status = 200, headers } = {}) =>
      new Response(jsonText(value, redactor), {
        status,
        headers: { "content-type": "application/json", ...clean(headers) },
      }),
    events(gen, { headers, gone, onError }) {
      const encoder = new TextEncoder();
      /** The caller left: what a pull still under way brings is no one's. */
      let left = false;
      const body = new ReadableStream<Uint8Array>(
        {
          async pull(controller) {
            try {
              const next = await gen.next();
              if (left) return;
              if (next.done === true) controller.close();
              else controller.enqueue(encoder.encode(eventText(next.value, redactor)));
            } catch (e) {
              gone.abort();
              if (left) return;
              onError?.(e);
              controller.error(e);
            }
          },
          async cancel() {
            left = true;
            gone.abort();
            await gen.return();
          },
        },
        { highWaterMark: 0 },
      );
      return new Response(body, {
        headers: {
          ...clean(headers),
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
        },
      });
    },
  };
}

type Json = Record<string, unknown>;
const object = (v: unknown): Json | undefined =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : undefined;

/** One text of a delta that streams on its own: where it is, and how to write it there or alone. */
interface Field {
  name: string;
  text: string;
  set(text: string): void;
  /** A delta holding this text and what says where it goes. */
  alone(text: string): Json;
}

/** Every string of `holder` at any depth, but a role; an element of a list is named by its `index`, else its place. */
function* fields(holder: Json, path: string, wrap: (v: Json) => Json): Generator<Field> {
  for (const [key, v] of Object.entries(holder)) {
    const name = `${path}.${key}`;
    if (typeof v === "string") {
      if (key === "role") continue;
      yield {
        name,
        text: v,
        set: (text) => {
          holder[key] = text;
        },
        alone: (text) => wrap({ [key]: text }),
      };
    } else if (Array.isArray(v)) {
      for (const [i, element] of v.entries()) {
        const at = object(element);
        if (at === undefined) continue;
        const index = Number.isInteger(at.index) ? (at.index as number) : i;
        yield* fields(at, `${name}[${index}]`, (inner) => wrap({ [key]: [{ index, ...inner }] }));
      }
    } else {
      const inner = object(v);
      if (inner !== undefined) yield* fields(inner, name, (x) => wrap({ [key]: x }));
    }
  }
}

/**
 * The key taken out of a stream's texts where it is split between events,
 * which the exit, seeing one event at a time, cannot: each text of each
 * choice's delta has a redactor of its own that holds back what could be the
 * key's beginning. What a choice's last event finds held goes into that
 * event's own text, or before it when the event has no such text, so a text
 * never comes out of order.
 */
export function heldTexts(redactor: Redactor) {
  const held = new Map<string, { index: number; field: FieldRedactor; at: Field }>();
  return {
    /** Redacts the delta in place; gives the deltas to send before it. */
    pass(index: number, delta: Json | undefined, last: boolean): Json[] {
      for (const at of delta === undefined ? [] : [...fields(delta, String(index), (v) => v)]) {
        let h = held.get(at.name);
        if (h === undefined) {
          h = { index, field: redactor.field(), at };
          held.set(at.name, h);
        }
        at.set(h.field.push(at.text) + (last ? h.field.end() : ""));
        if (last) held.delete(at.name);
      }
      return last ? this.rest(index).map((r) => r.delta) : [];
    },
    /** What is still held of `index`'s texts, or of every choice's, as deltas of their own. */
    rest(index?: number): { index: number; delta: Json }[] {
      const out: { index: number; delta: Json }[] = [];
      for (const [name, h] of held) {
        if (index !== undefined && h.index !== index) continue;
        held.delete(name);
        const text = h.field.end();
        if (text !== "") out.push({ index: h.index, delta: h.at.alone(text) });
      }
      return out;
    },
  };
}

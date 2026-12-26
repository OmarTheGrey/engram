// The one way out (card GV36's recheck). Every body and header the gateway
// sends is made here and nowhere else (test/out.test.ts reads the sources to
// hold it), from values, never from an upstream's own text: a value is written
// as JSON with the upstream's key taken out of its every string, names
// included, and with each character a client could take for a line end
// escaped. So nothing an upstream sends, whatever part of a reply it is in,
// reaches a caller past the redactor or as a line the gateway did not write,
// and a filter that forgets either cannot leak: it has no text to give.
import type { FieldRedactor, Redactor } from "./redact.ts";

/** How deep a value may nest: far past any chat's, far short of what recursion bears. */
const MAX_DEPTH = 100;
/** Whether a parsed value nests deeper than that; found without recursion. */
export function isDeep(value: unknown): boolean {
  const left: [unknown, number][] = [[value, 0]];
  for (let next = left.pop(); next !== undefined; next = left.pop()) {
    const [v, depth] = next;
    if (typeof v !== "object" || v === null) continue;
    if (depth >= MAX_DEPTH) return true;
    for (const x of Object.values(v)) left.push([x, depth + 1]);
  }
  return false;
}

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
              // The listener prints what a stream fails with: never this one's own words.
              controller.error(new Error("the reply could not be sent"));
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

/**
 * The texts a client puts together from a stream's deltas, by where they are
 * in one: those the openai library and pi's client join
 * (test/out.test.ts and scripts/test/gateway-joined.test.ts read them from the
 * two). Every other string (an id, a name, a type, a citation's words, an
 * encrypted entry's data) comes whole in one event, and a client keeps the
 * first or the last, so nothing of it may be held for a later one.
 */
export const JOINED: ReadonlySet<string> = new Set([
  "content",
  "refusal",
  "reasoning",
  "reasoning_content",
  "reasoning_text",
  "reasoning_details[].text",
  "reasoning_details[].summary",
  "function_call.arguments",
  "tool_calls[].function.arguments",
  "tool_calls[].custom.input",
  "audio.data",
  "audio.transcript",
]);
/** The most texts held at once: more than any reply streams side by side. */
const MOST_HELD = 64;

/** One text of a delta that streams on its own: where it is, and how to write it there or alone. */
interface Field {
  name: string;
  text: string;
  set(text: string): void;
  /** A delta holding this text and what says where it goes. */
  alone(text: string): Json;
}

/** Every joined text of `holder`; an element of a list is named by its `index`, else its place. */
function* fields(
  holder: Json,
  path: string,
  shape: string,
  wrap: (v: Json) => Json,
): Generator<Field> {
  for (const [key, v] of Object.entries(holder)) {
    const name = `${path}.${key}`;
    const here = `${shape}${key}`;
    if (typeof v === "string") {
      if (!JOINED.has(here)) continue;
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
        // What says which element this is, and of what kind, goes with a part of it sent alone.
        const said: Json = {
          ...(Number.isInteger(at.index) ? { index: at.index } : {}),
          ...(typeof at.type === "string" ? { type: at.type } : {}),
        };
        yield* fields(at, `${name}[${said.index ?? i}]`, `${here}[].`, (inner) =>
          wrap({ [key]: [{ ...said, ...inner }] }),
        );
      }
    } else {
      const inner = object(v);
      if (inner !== undefined) yield* fields(inner, name, `${here}.`, (x) => wrap({ [key]: x }));
    }
  }
}

/**
 * The key taken out of a stream's texts where it is split between events,
 * which the exit, seeing one event at a time, cannot: each text of each
 * choice's delta has a redactor of its own that holds back what could be the
 * key's beginning. What a choice's last event finds held goes into that
 * event's own text, or before it when the event has no such text, so a text
 * never comes out of order. When another text of the choice goes on alone,
 * the few characters held of this one go before it, so a client that shows
 * the texts as they come sees each end where it ended.
 */
export function heldTexts(redactor: Redactor) {
  interface Held {
    index: number;
    field: FieldRedactor;
    alone: Field["alone"];
  }
  const held = new Map<string, Held>();
  return {
    /** Redacts the delta in place; gives the deltas to send before it. */
    pass(index: number, delta: Json | undefined, last: boolean): Json[] {
      const here = delta === undefined ? [] : [...fields(delta, String(index), "", (v) => v)];
      const names = new Set(here.map((f) => f.name));
      const before: Json[] = [];
      // Anything else that goes on: another text, or a tool call that has only its name yet.
      if (Object.entries(delta ?? {}).some(([k, v]) => k !== "role" && v !== null))
        for (const [name, h] of held) {
          if (h.index !== index || names.has(name)) continue;
          const text = h.field.release();
          if (text !== "") before.push(h.alone(text));
        }
      for (const at of here) {
        const h = held.get(at.name) ?? { index, field: redactor.field(), alone: at.alone };
        at.set(h.field.push(at.text) + (last ? h.field.end() : ""));
        if (!h.field.waiting) held.delete(at.name);
        else if (held.has(at.name) || held.size < MOST_HELD) held.set(at.name, h);
        else at.set(`${at.text === "" ? "" : redactor.text(at.text)}`);
      }
      return last ? [...before, ...this.rest(index).map((r) => r.delta)] : before;
    },
    /** What is still held of `index`'s texts, or of every choice's, as deltas of their own. */
    rest(index?: number): { index: number; delta: Json }[] {
      const out: { index: number; delta: Json }[] = [];
      for (const [name, h] of held) {
        if (index !== undefined && h.index !== index) continue;
        held.delete(name);
        const text = h.field.end();
        if (text !== "") out.push({ index: h.index, delta: h.alone(text) });
      }
      return out;
    },
  };
}

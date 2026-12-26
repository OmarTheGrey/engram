// The reply's way back (card GV36): the upstream's server-sent events read
// one at a time (sse.ts) and passed through the mode's filter, and a whole
// reply the same way. One event is read only when the caller has taken what
// came before it, so a slow caller slows the upstream, and a caller that is
// gone ends it (app.ts).
//
// annotate passes what the upstream wrote but for these: a field named
// `engram`, which only the gateway may write, is taken out; the upstream's
// key is taken out wherever it is written as it is (redact.ts); a line ends
// in LF, and a character some clients take for a line end is escaped; and an
// error's words come in the gateway's own error. An event none of them
// touches is passed line for line. strict writes every chunk itself, from
// the filtered text, the caller's own model name and an id of the gateway's,
// so nothing else an upstream sends (a tool call, reasoning, a log
// probability, an id, a field no one has heard of) carries prose past the
// filter.
//
// Both end with one chunk that says what the gateway says of the reply
// (Meta), its one choice empty, so a client that reads `choices[0].delta` of
// every chunk reads this one too.
//
// A reply that stops short is said to: that chunk has `complete: false`, an
// error event follows and `[DONE]` is never sent, so a client does not take
// half an answer for a whole one. So is one whose events are not chat
// chunks, or name a choice the request did not ask for: each choice has a
// filter of its own, and an upstream could otherwise make them without end.
import { type CitationEvidence, checkCitations } from "@engram/core";
import { errorBody } from "./errors.ts";
import type { Meta } from "./meta.ts";
import type { FieldRedactor, Redactor } from "./redact.ts";
import { dataLine, type SseEvent, sseEvents, writeEvent } from "./sse.ts";
import type { ReplyFilter } from "./strict.ts";
import { MAX_REPLY_CHARS, UpstreamCut } from "./upstream.ts";

const sse = (value: unknown) => writeEvent([dataLine(JSON.stringify(value))]);
const DONE = "data: [DONE]\n\n";
/** A comment, which every client skips: it says the reply is still coming. */
const WAITING = ": waiting\n\n";
/** How long strict shows nothing before it says so, in ms. */
export const WAITING_MS = 10_000;

type Json = Record<string, unknown>;
const object = (v: unknown): Json | undefined =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : undefined;
const parsed = (text: string): Json | undefined => {
  try {
    return object(JSON.parse(text));
  } catch {
    return undefined;
  }
};

/** A stream or a reply that is not one the gateway will pass on. */
const malformed = (what: string) =>
  new UpstreamCut("upstream_malformed", `the upstream sent ${what}`);

/** A chunk's or a reply's choices, each with its index; UpstreamCut for one the request did not ask for. */
function choicesOf(v: Json, n: number): { index: number; choice: Json }[] {
  const all: unknown = v.choices ?? [];
  if (!Array.isArray(all) || all.length > n) throw malformed("choices that were not asked for");
  return all.map((c: unknown, i) => {
    const choice = object(c);
    const index = choice?.index ?? i;
    if (choice === undefined || !Number.isInteger(index) || Number(index) < 0 || Number(index) >= n)
      throw malformed("a choice that was not asked for");
    return { index: index as number, choice };
  });
}

/** An item id written whole or to its second group, as a citation of a memory is. */
const ITEM_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}(?:-[0-9a-f-]*)?|[0-9a-f]{32})$/i;
/** The most unreleased ids a reply's metadata lists. */
const MAX_UNVERIFIED = 50;

/** One citation of a reply, and whether what it names was released for this request. */
export interface CheckedCitation {
  item_id: string;
  verified: boolean;
}

/**
 * The citations of a reply as it streams (annotate): each bracket read by
 * core's citation check against what was released. A bracket that names a
 * released item, exactly or loosely, is verified; one that looks like an
 * item id and names none is not. Any other bracket is prose.
 */
export function citationScan(evidence: CitationEvidence) {
  let held = "";
  const verified = new Set<string>();
  const unverified = new Set<string>();
  return {
    push(piece: string): void {
      held += piece;
      for (const m of held.matchAll(/\[([^[\]\n]{1,800})\]/g)) {
        const check = checkCitations(evidence, m[0]);
        for (const id of check.cited_item_ids) verified.add(id);
        for (const { written } of check.uncited) {
          const id = written.replace(/^(?:item|id|ref|source)\s*[:#]?\s*|^#\s*/i, "");
          if (ITEM_ID.test(id) && unverified.size < MAX_UNVERIFIED) unverified.add(id);
        }
      }
      const open = held.lastIndexOf("[");
      const rest = open < 0 ? "" : held.slice(open);
      held = /[\]\n]/.test(rest) || rest.length > 802 ? "" : rest;
    },
    result: (): CheckedCitation[] => [
      ...[...verified].map((item_id) => ({ item_id, verified: true })),
      ...[...unverified].map((item_id) => ({ item_id, verified: false })),
    ],
  };
}

/** What the gateway adds to a reply: its metadata, given how the reply went. */
export type MetaOf = (reply: Pick<Meta, "complete" | "citations" | "withheld_sentences">) => Meta;

/** What names a chunk: its id, its time and its model. */
interface Envelope {
  id: string;
  created: number;
  model: string;
}

/** What both filters need of the request. */
export interface ReplyContext {
  meta: MetaOf;
  /** The gateway's own id and time, and the model as the caller named it. */
  envelope: Envelope;
  /** How many choices the request asked for. */
  n: number;
  /** Takes the upstream's key out of what it says. */
  redactor: Redactor;
  /** Milliseconds on a monotonic clock. */
  timer?: () => number;
}

type Failure = ReturnType<typeof errorBody>;
/** Why a stream ended short, as its error event says it. */
const cutError = (e: unknown): Failure =>
  e instanceof UpstreamCut
    ? errorBody(502, e.code, `${e.message}; the reply above is not whole`)
    : errorBody(
        502,
        "upstream_cut",
        e === undefined
          ? "the upstream's reply ended before it was finished; it is not whole"
          : "the upstream's reply could not be read; it is not whole",
      );

/** Whether the choices seen so far have all finished, for an upstream that sends no `[DONE]`. */
class Finishes {
  private readonly open = new Map<number, boolean>();
  see(index: number, choice: Json): void {
    this.open.set(index, typeof choice.finish_reason === "string" || this.open.get(index) === true);
  }
  all(): boolean {
    return this.open.size > 0 && [...this.open.values()].every(Boolean);
  }
}

/** Each citation once, across a reply's choices; verified when any of them was. */
const once = (all: readonly CheckedCitation[]): CheckedCitation[] => [
  ...new Map(all.map((c) => [c.item_id, c])).values(),
];

/** Where the text of a delta lies: a field of its own, a tool call's or a function call's. */
interface Slot {
  /** What names it among its choice's. */
  name: string;
  text: string;
  /** Puts other text in its place. */
  set(text: string): void;
  /** A delta holding this field alone. */
  alone(text: string): Json;
}

/** The text fields of a delta, each of which streams on its own. */
function* slots(delta: Json): Generator<Slot> {
  for (const [key, v] of Object.entries(delta)) {
    if (key === "role") continue;
    if (typeof v === "string")
      yield {
        name: key,
        text: v,
        set: (text) => {
          delta[key] = text;
        },
        alone: (text) => ({ [key]: text }),
      };
  }
  const call = (holder: Json | undefined, name: string, wrap: (f: Json) => Json) =>
    ["name", "arguments"].flatMap((key): Slot[] => {
      const v = holder?.[key];
      return typeof v !== "string" || holder === undefined
        ? []
        : [
            {
              name: `${name}.${key}`,
              text: v,
              set: (text) => {
                holder[key] = text;
              },
              alone: (text) => wrap({ [key]: text }),
            },
          ];
    });
  yield* call(object(delta.function_call), "function_call", (f) => ({ function_call: f }));
  if (Array.isArray(delta.tool_calls))
    for (const [i, c] of (delta.tool_calls as unknown[]).entries()) {
      const tool = object(c);
      const index = tool?.index ?? i;
      yield* call(object(tool?.function), `tool_calls.${String(index)}`, (f) => ({
        tool_calls: [{ index, function: f }],
      }));
    }
}

/** The key taken out of a stream's text fields, which it may be split across the events of. */
function streamRedactor(redactor: Redactor) {
  const fields = new Map<string, { field: FieldRedactor; index: number; slot: Slot }>();
  return {
    /** Redacts the choice's delta in place; true when it changed. */
    delta(index: number, choice: Json): boolean {
      const delta = object(choice.delta);
      if (delta === undefined) return false;
      let changed = false;
      for (const slot of slots(delta)) {
        const name = `${index}.${slot.name}`;
        let held = fields.get(name);
        if (held === undefined) {
          held = { field: redactor.field(), index, slot };
          fields.set(name, held);
        }
        const out = held.field.push(slot.text);
        if (out === slot.text) continue;
        slot.set(out);
        changed = true;
      }
      return changed;
    },
    /** What is still held back of `index`'s fields, or of every choice's, as deltas of its own. */
    *rest(index?: number): Generator<{ index: number; delta: Json }> {
      for (const [name, held] of fields) {
        if (index !== undefined && held.index !== index) continue;
        const text = held.field.end();
        fields.delete(name);
        if (text !== "") yield { index: held.index, delta: held.slot.alone(text) };
      }
    },
  };
}

/** An event's lines, its data in place of the ones it had when given. */
const eventLines = (event: SseEvent, redactor: Redactor, data?: string) => {
  const lines = event.lines
    .filter((l) => data === undefined || !/^data(?::|$)/.test(l))
    .map((l) => redactor.text(l));
  return writeEvent(data === undefined ? lines : [...lines, dataLine(data)]);
};

export async function* annotateStream(
  pieces: AsyncIterable<string>,
  evidence: CitationEvidence,
  ctx: ReplyContext,
): AsyncGenerator<string, void, undefined> {
  const { redactor } = ctx;
  const scans = new Map<number, ReturnType<typeof citationScan>>();
  const finishes = new Finishes();
  const keys = streamRedactor(redactor);
  let named: Json = ctx.envelope as unknown as Json;
  let whole = false;
  let failure: Failure | undefined;
  const own = (index: number, delta: Json) =>
    sse({
      ...envelopeOf(named, ctx.envelope),
      object: "chat.completion.chunk",
      choices: [{ index, delta, finish_reason: null }],
    });
  try {
    for await (const event of sseEvents(pieces)) {
      if (event.data === "[DONE]") {
        whole = true;
        break;
      }
      if (event.data === undefined) {
        yield eventLines(event, redactor);
        continue;
      }
      const chunk = parsed(event.data);
      if (chunk === undefined) throw malformed("an event that is not JSON");
      if (chunk.error !== undefined && chunk.error !== null) {
        const said = object(chunk.error)?.message;
        failure = errorBody(
          502,
          "upstream_error",
          `the upstream failed during its reply${typeof said === "string" ? `: ${redactor.text(said).slice(0, 2000)}` : ""}`,
        );
        break;
      }
      let changed = Object.hasOwn(chunk, "engram");
      if (changed) delete chunk.engram;
      for (const { index, choice } of choicesOf(chunk, ctx.n)) {
        const content = object(choice.delta)?.content;
        if (typeof content === "string") {
          let scan = scans.get(index);
          if (scan === undefined) {
            scan = citationScan(evidence);
            scans.set(index, scan);
          }
          scan.push(content);
        }
        if (keys.delta(index, choice)) changed = true;
        finishes.see(index, choice);
        // A choice that ends lets go of what was held of it, before it ends.
        if (typeof choice.finish_reason === "string")
          for (const r of keys.rest(index)) yield own(r.index, r.delta);
      }
      const clean = redactor.value(chunk);
      named = clean;
      yield changed || clean !== chunk || /[\u0085\u2028\u2029]/.test(event.data)
        ? eventLines(event, redactor, JSON.stringify(clean))
        : eventLines(event, redactor);
    }
    whole ||= failure === undefined && finishes.all();
  } catch (e) {
    failure = cutError(e);
  }
  for (const r of keys.rest()) yield own(r.index, r.delta);
  const citations = [...scans.values()].flatMap((s) => s.result());
  yield sse({
    ...envelopeOf(named, ctx.envelope),
    object: "chat.completion.chunk",
    choices: [{ index: 0, delta: {}, finish_reason: null }],
    engram: ctx.meta({ complete: whole, citations: once(citations) }),
  });
  yield whole ? DONE : sse(failure ?? cutError(undefined));
}

/** An id or a model's name, as any upstream writes one. */
const NAME = /^[\w.:/@+-]{1,128}$/;
/** What names the gateway's own chunk among an upstream's in annotate: that upstream's, where they are names. */
function envelopeOf(from: Json, or: Envelope): Envelope {
  const name = (v: unknown, own: string) => (typeof v === "string" && NAME.test(v) ? v : own);
  return {
    id: name(from.id, or.id),
    created: Number.isSafeInteger(from.created) ? (from.created as number) : or.created,
    model: name(from.model, or.model),
  };
}

const FINISH = new Set(["stop", "length", "content_filter"]);
const finishOf = (v: unknown) => (typeof v === "string" && FINISH.has(v) ? v : "stop");
/** A usage block's counts and nothing else. */
function usageOf(v: unknown): Json | undefined {
  const u = object(v);
  if (u === undefined) return undefined;
  const counts = ["prompt_tokens", "completion_tokens", "total_tokens"].filter((k) =>
    Number.isSafeInteger(u[k]),
  );
  return counts.length === 0 ? undefined : Object.fromEntries(counts.map((k) => [k, u[k]]));
}

/** strict's filter with the key taken out of what it reads, and of what it shows. */
function guarded(filter: ReplyFilter, redactor: Redactor): ReplyFilter {
  const field = redactor.field();
  return {
    push: (piece) => redactor.text(filter.push(field.push(piece))),
    end: (whole) => redactor.text(filter.push(field.end()) + filter.end(whole)),
    report: () => filter.report(),
  };
}

export async function* strictStream(
  pieces: AsyncIterable<string>,
  filterOf: () => ReplyFilter,
  ctx: ReplyContext,
): AsyncGenerator<string, void, undefined> {
  const timer = ctx.timer ?? (() => performance.now());
  const filters = new Map<number, ReplyFilter>([[0, guarded(filterOf(), ctx.redactor)]]);
  const reasons = new Map<number, string>();
  const finishes = new Finishes();
  let usage: Json | undefined;
  let whole = false;
  let failure: Failure | undefined;
  const chunk = (index: number, delta: Json, finish: string | null) =>
    sse({
      ...ctx.envelope,
      object: "chat.completion.chunk",
      choices: [{ index, delta, finish_reason: finish }],
    });
  const begun = new Set<number>();
  const say = (index: number, content: string) => {
    if (content === "") return "";
    const role = begun.has(index) ? {} : { role: "assistant" };
    begun.add(index);
    return chunk(index, { ...role, content }, null);
  };
  let said = timer();
  try {
    for await (const event of sseEvents(pieces)) {
      if (event.data === "[DONE]") {
        whole = true;
        break;
      }
      let out = "";
      if (event.data !== undefined) {
        const from = parsed(event.data);
        if (from === undefined) throw malformed("an event that is not JSON");
        if (from.error !== undefined && from.error !== null) {
          failure = errorBody(502, "upstream_error", "the upstream failed during its reply");
          break;
        }
        usage = usageOf(from.usage) ?? usage;
        for (const { index, choice } of choicesOf(from, ctx.n)) {
          let filter = filters.get(index);
          if (filter === undefined) {
            filter = guarded(filterOf(), ctx.redactor);
            filters.set(index, filter);
          }
          finishes.see(index, choice);
          if (typeof choice.finish_reason === "string")
            reasons.set(index, finishOf(choice.finish_reason));
          const content = object(choice.delta)?.content;
          if (typeof content === "string") out += say(index, filter.push(content));
        }
      }
      // Prose is being withheld, or not yet there: the caller is told only that the reply goes on.
      if (out === "" && timer() - said >= WAITING_MS) out = WAITING;
      if (out !== "") {
        said = timer();
        yield out;
      }
    }
    whole ||= failure === undefined && finishes.all();
  } catch (e) {
    failure = cutError(e);
  }
  for (const [index, filter] of filters) {
    const out = say(index, filter.end(whole));
    if (out !== "") yield out;
    if (whole) yield chunk(index, {}, reasons.get(index) ?? "stop");
  }
  yield sse({
    ...ctx.envelope,
    object: "chat.completion.chunk",
    choices: [{ index: 0, delta: {}, finish_reason: null }],
    ...(usage === undefined ? {} : { usage }),
    engram: ctx.meta({ complete: whole, ...reportOf(filters.values()) }),
  });
  yield whole ? DONE : sse(failure ?? cutError(undefined));
}

/** What the filters of a reply's choices did, together. */
function reportOf(filters: Iterable<ReplyFilter>) {
  const reports = [...filters].map((f) => f.report());
  return {
    citations: once(
      reports.flatMap((r) => r.cited.map((item_id) => ({ item_id, verified: true }))),
    ),
    withheld_sentences: reports.reduce((n, r) => n + r.withheld, 0),
  };
}

/** A whole reply read to its end; UpstreamCut when it is cut, too large or not a completion. */
export async function readReply(
  pieces: AsyncIterable<string>,
): Promise<{ text: string; value: Json }> {
  const all: string[] = [];
  let length = 0;
  for await (const piece of pieces) {
    all.push(piece);
    length += piece.length;
    if (length > MAX_REPLY_CHARS)
      throw new UpstreamCut("upstream_too_large", "the upstream's reply is too large");
  }
  const text = all.join("");
  const value = parsed(text);
  if (value === undefined || !Array.isArray(value.choices))
    throw new UpstreamCut("upstream_cut", "the upstream's reply is not a whole chat completion");
  return { text, value };
}

/** The upstream's reply with the gateway's `engram` field added: its own text where nothing had to be taken out. */
export function annotateReply(
  reply: { text: string; value: Json },
  evidence: CitationEvidence,
  ctx: Pick<ReplyContext, "meta" | "n" | "redactor">,
): string {
  const citations = choicesOf(reply.value, ctx.n).flatMap(({ choice }) => {
    const content = object(choice.message)?.content;
    const scan = citationScan(evidence);
    if (typeof content === "string") scan.push(content);
    return scan.result();
  });
  const { engram: _forged, ...rest } = reply.value;
  const clean = ctx.redactor.value(rest);
  const text =
    clean === rest && !Object.hasOwn(reply.value, "engram") ? reply.text : JSON.stringify(clean);
  const engram = JSON.stringify(ctx.meta({ complete: true, citations: once(citations) }));
  // The reply is an object with choices in it, so its last brace closes it after a member.
  const at = text.lastIndexOf("}");
  return `${text.slice(0, at)},"engram":${engram}${text.slice(at)}`;
}

/** A reply of the gateway's own, its prose filtered. */
export function strictReply(
  reply: { value: Json },
  filterOf: () => ReplyFilter,
  ctx: Pick<ReplyContext, "meta" | "envelope" | "n" | "redactor">,
): string {
  const filters: ReplyFilter[] = [];
  const from = choicesOf(reply.value, ctx.n);
  const choices = (from.length === 0 ? [{ index: 0, choice: {} as Json }] : from).map(
    ({ index, choice }) => {
      const filter = guarded(filterOf(), ctx.redactor);
      filters.push(filter);
      const said = object(choice.message)?.content;
      const content = (typeof said === "string" ? filter.push(said) : "") + filter.end(true);
      return {
        index,
        message: { role: "assistant", content },
        finish_reason: finishOf(choice.finish_reason),
      };
    },
  );
  const usage = usageOf(reply.value.usage);
  return JSON.stringify({
    ...ctx.envelope,
    object: "chat.completion",
    choices,
    ...(usage === undefined ? {} : { usage }),
    engram: ctx.meta({ complete: true, ...reportOf(filters) }),
  });
}

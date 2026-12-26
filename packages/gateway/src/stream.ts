// The reply's way back (card GV36): the upstream's server-sent events read
// one at a time and passed through the mode's filter, and a whole reply the
// same way. One event is read only when the caller has taken what came
// before it, so a slow caller slows the upstream, and a caller that is gone
// ends it (app.ts).
//
// annotate passes each event as the upstream wrote it, but for a field named
// `engram`, which only the gateway may write, and adds one last chunk before
// `[DONE]`: no choices, and what the gateway says of the reply (Meta). strict
// writes every chunk itself, from the filtered text and a short list of
// fields, so nothing else an upstream sends (a tool call, reasoning, a log
// probability, a field no one has heard of) carries prose past the filter.
//
// A reply that stops short is said to: the last chunk has `complete: false`,
// an error event follows and `[DONE]` is never sent, so a client does not
// take half an answer for a whole one.
import { type CitationEvidence, checkCitations } from "@engram/core";
import { errorBody } from "./errors.ts";
import type { Meta } from "./meta.ts";
import type { ReplyFilter } from "./strict.ts";
import { MAX_REPLY_CHARS, UpstreamCut } from "./upstream.ts";

/** One server-sent event: as it was written, and its data when it has any. */
export interface SseEvent {
  raw: string;
  data: string | undefined;
}

/** The events of a stream of text pieces cut anywhere; a last one with no blank line after it was cut off. */
export async function* sseEvents(
  pieces: AsyncIterable<string>,
): AsyncGenerator<SseEvent, void, undefined> {
  let held = "";
  for await (const piece of pieces) {
    held += piece;
    for (;;) {
      const end = /\r?\n\r?\n/.exec(held);
      if (end === null) break;
      const raw = held.slice(0, end.index + end[0].length);
      held = held.slice(raw.length);
      const data = raw
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).replace(/^ /, ""));
      yield { raw, data: data.length === 0 ? undefined : data.join("\n") };
    }
    if (held.length > MAX_REPLY_CHARS)
      throw new UpstreamCut("upstream_too_large", "the upstream sent an event without an end");
  }
}

const sse = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
const DONE = "data: [DONE]\n\n";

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
const choicesOf = (v: Json | undefined): Json[] => {
  const all: unknown = v?.choices;
  return Array.isArray(all) ? all.map(object).filter((c) => c !== undefined) : [];
};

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

/** Why a stream ended short, as its error event says it. */
const cutError = (e: unknown) =>
  e instanceof UpstreamCut
    ? errorBody(502, e.code, `${e.message}; the reply above is not whole`)
    : errorBody(502, "upstream_cut", "the upstream's reply could not be read; it is not whole");

/** `text` without its top-level `engram` field, which an upstream may not write; other bytes as they were. */
function withoutEngram(text: string): string {
  if (!text.includes("engram") && !text.includes("\\u")) return text;
  const value = parsed(text);
  if (value === undefined || !Object.hasOwn(value, "engram")) return text;
  const { engram: _forged, ...rest } = value;
  return JSON.stringify(rest);
}

/** The fields a chunk of the gateway's own takes from the upstream's chunks. */
interface Envelope {
  id: string;
  created: number;
  model: string;
}
/** An id or a model's name, as any upstream writes one; anything else could carry prose. */
const NAME = /^[\w.:/@+-]{1,128}$/;
function envelope(from: Json | undefined, before: Envelope): Envelope {
  const name = (v: unknown, or: string) => (typeof v === "string" && NAME.test(v) ? v : or);
  return {
    id: name(from?.id, before.id),
    created: Number.isSafeInteger(from?.created) ? (from?.created as number) : before.created,
    model: name(from?.model, before.model),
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

/** What both filters need of the request. */
export interface ReplyContext {
  meta: MetaOf;
  /** The id, time and model a chunk of the gateway's own carries until the upstream names its own. */
  envelope: Envelope;
  /** Takes the upstream's key out of a text. */
  redact(text: string): string;
}

/** Whether the choices seen so far have all finished, for an upstream that sends no `[DONE]`. */
class Finishes {
  private readonly open = new Map<number, boolean>();
  see(chunk: Json | undefined): void {
    for (const c of choicesOf(chunk))
      this.open.set(
        Number(c.index ?? 0),
        typeof c.finish_reason === "string" || this.open.get(Number(c.index ?? 0)) === true,
      );
  }
  all(): boolean {
    return this.open.size > 0 && [...this.open.values()].every(Boolean);
  }
}

export async function* annotateStream(
  pieces: AsyncIterable<string>,
  evidence: CitationEvidence,
  ctx: ReplyContext,
): AsyncGenerator<string, void, undefined> {
  const scans = new Map<number, ReturnType<typeof citationScan>>();
  const finishes = new Finishes();
  let last = ctx.envelope;
  let whole = false;
  let failure: ReturnType<typeof errorBody> | undefined;
  try {
    for await (const event of sseEvents(pieces)) {
      if (event.data === "[DONE]") {
        whole = true;
        break;
      }
      const chunk = event.data === undefined ? undefined : parsed(event.data);
      if (chunk !== undefined && chunk.error !== undefined && chunk.error !== null) {
        const said = object(chunk.error)?.message;
        failure = errorBody(
          502,
          "upstream_error",
          `the upstream failed during its reply${typeof said === "string" ? `: ${ctx.redact(said).slice(0, 2000)}` : ""}`,
        );
        break;
      }
      last = envelope(chunk, last);
      finishes.see(chunk);
      for (const c of choicesOf(chunk)) {
        const content = object(c.delta)?.content;
        if (typeof content !== "string") continue;
        const index = Number(c.index ?? 0);
        let scan = scans.get(index);
        if (scan === undefined) {
          scan = citationScan(evidence);
          scans.set(index, scan);
        }
        scan.push(content);
      }
      const safe = event.data === undefined ? undefined : withoutEngram(event.data);
      yield safe === event.data ? event.raw : `data: ${safe}\n\n`;
    }
    whole ||= failure === undefined && finishes.all();
  } catch (e) {
    failure = cutError(e);
  }
  const citations = [...scans.values()].flatMap((s) => s.result());
  const meta = ctx.meta({ complete: whole, citations: once(citations) });
  yield sse({ ...last, object: "chat.completion.chunk", choices: [], engram: meta });
  yield whole ? DONE : sse(failure ?? cutError(undefined));
}

/** Each citation once, across a reply's choices. */
const once = (all: readonly CheckedCitation[]): CheckedCitation[] => [
  ...new Map(all.map((c) => [c.item_id, c])).values(),
];

export async function* strictStream(
  pieces: AsyncIterable<string>,
  filterOf: () => ReplyFilter,
  ctx: ReplyContext,
): AsyncGenerator<string, void, undefined> {
  const filters = new Map<number, ReplyFilter>([[0, filterOf()]]);
  const reasons = new Map<number, string>();
  const finishes = new Finishes();
  let head = ctx.envelope;
  let usage: Json | undefined;
  let whole = false;
  let failure: ReturnType<typeof errorBody> | undefined;
  const chunk = (index: number, delta: Json, finish: string | null) =>
    sse({
      ...head,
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
  try {
    for await (const event of sseEvents(pieces)) {
      if (event.data === "[DONE]") {
        whole = true;
        break;
      }
      const from = event.data === undefined ? undefined : parsed(event.data);
      if (from === undefined) continue;
      if (from.error !== undefined && from.error !== null) {
        failure = errorBody(502, "upstream_error", "the upstream failed during its reply");
        break;
      }
      if (begun.size === 0) head = envelope(from, head);
      finishes.see(from);
      usage = usageOf(from.usage) ?? usage;
      for (const c of choicesOf(from)) {
        const index = Number.isSafeInteger(c.index) ? (c.index as number) : 0;
        let filter = filters.get(index);
        if (filter === undefined) {
          filter = filterOf();
          filters.set(index, filter);
        }
        if (typeof c.finish_reason === "string") reasons.set(index, finishOf(c.finish_reason));
        const content = object(c.delta)?.content;
        if (typeof content !== "string") continue;
        const out = say(index, filter.push(content));
        if (out !== "") yield out;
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
    ...head,
    object: "chat.completion.chunk",
    choices: [],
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
  let text = "";
  for await (const piece of pieces) {
    text += piece;
    if (text.length > MAX_REPLY_CHARS)
      throw new UpstreamCut("upstream_too_large", "the upstream's reply is too large");
  }
  const value = parsed(text);
  if (value === undefined || !Array.isArray(value.choices))
    throw new UpstreamCut("upstream_cut", "the upstream's reply is not a whole chat completion");
  return { text, value };
}

/** The upstream's reply as it was written, with the gateway's `engram` field added. */
export function annotateReply(
  reply: { text: string; value: Json },
  evidence: CitationEvidence,
  meta: MetaOf,
): string {
  const citations = choicesOf(reply.value).flatMap((c) => {
    const content = object(c.message)?.content;
    const scan = citationScan(evidence);
    if (typeof content === "string") scan.push(content);
    return scan.result();
  });
  const text = withoutEngram(reply.text);
  const engram = JSON.stringify(meta({ complete: true, citations: once(citations) }));
  // The reply is an object with choices in it, so its last brace closes it after a member.
  const at = text.lastIndexOf("}");
  return `${text.slice(0, at)},"engram":${engram}${text.slice(at)}`;
}

/** A reply of the gateway's own, its prose filtered. */
export function strictReply(
  reply: { value: Json },
  filterOf: () => ReplyFilter,
  ctx: Pick<ReplyContext, "meta" | "envelope">,
): string {
  const filters: ReplyFilter[] = [];
  const from = choicesOf(reply.value);
  const choices = (from.length === 0 ? [{}] : from).map((c: Json, i) => {
    const filter = filterOf();
    filters.push(filter);
    const said = object(c.message)?.content;
    const content = (typeof said === "string" ? filter.push(said) : "") + filter.end(true);
    return {
      index: Number.isSafeInteger(c.index) ? c.index : i,
      message: { role: "assistant", content },
      finish_reason: finishOf(c.finish_reason),
    };
  });
  const usage = usageOf(reply.value.usage);
  return JSON.stringify({
    ...envelope(reply.value, ctx.envelope),
    object: "chat.completion",
    choices,
    ...(usage === undefined ? {} : { usage }),
    engram: ctx.meta({ complete: true, ...reportOf(filters) }),
  });
}

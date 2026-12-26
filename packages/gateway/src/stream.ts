// The reply's way back (card GV36): the upstream's server-sent events read
// one at a time (sse.ts) and passed through the mode's filter, and a whole
// reply the same way. One event is read only when the caller has taken what
// came before it, so a slow caller slows the upstream, and a caller that is
// gone ends it (out.ts).
//
// Both filters give values, never text: out.ts alone writes them, with the
// upstream's key taken out and every line end escaped, so neither has to.
//
// annotate passes every chunk the upstream sent but for these: a field named
// `engram`, which only the gateway may write, is taken out; a comment, or an
// event's name or id, comes as the gateway's own comment; and an error's
// words come in the gateway's own error. strict sends nothing but that the
// reply still comes until it has ended and been read whole (strict.ts), and
// then writes it itself, with the caller's own model name and an id of the
// gateway's, so nothing else an upstream sends (a tool call, reasoning, a log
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
import { heldTexts, isDeep, type OutEvent } from "./out.ts";
import type { Redactor } from "./redact.ts";
import { sseEvents } from "./sse.ts";
import type { ReplyFilter, Withheld } from "./strict.ts";
import { MAX_REPLY_CHARS, UpstreamCut } from "./upstream.ts";

/** How often strict says that the reply still comes, in ms, whether or not the upstream says anything. */
export const WAITING_MS = 10_000;

type Json = Record<string, unknown>;
const object = (v: unknown): Json | undefined =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : undefined;
const parsed = (text: string): Json | undefined => {
  try {
    const value: unknown = JSON.parse(text);
    return isDeep(value) ? undefined : object(value);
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
/** The most unreleased ids a reply's metadata lists, and the most brackets of one text that are read. */
const MAX_UNVERIFIED = 50;
export const MAX_BRACKETS = 5_000;
/** The longest bracket read as a citation, as core's. */
const MAX_INNER = 800;

/** One citation of a reply, and whether what it names was released for this request. */
export interface CheckedCitation {
  item_id: string;
  verified: boolean;
}

/**
 * The citations of a reply as it streams (annotate): each bracket read by
 * core's citation check against what was released. A bracket that names a
 * released item, exactly or loosely, is verified; one that looks like an
 * item id and names none is not. Any other bracket is prose, and so is every
 * one past the MAX_BRACKETS-th.
 */
export function citationScan(evidence: CitationEvidence) {
  /** What a bracket holds so far; undefined outside one. */
  let inner: string | undefined;
  let read = 0;
  const verified = new Set<string>();
  const unverified = new Set<string>();
  function bracket(text: string) {
    if (text === "" || text.length > MAX_INNER || read >= MAX_BRACKETS) return;
    read++;
    const check = checkCitations(evidence, `[${text}]`);
    for (const id of check.cited_item_ids) verified.add(id);
    for (const { written } of check.uncited) {
      const id = written.replace(/^(?:item|id|ref|source)\s*[:#]?\s*|^#\s*/i, "");
      if (ITEM_ID.test(id) && unverified.size < MAX_UNVERIFIED) unverified.add(id);
    }
  }
  return {
    push(piece: string): void {
      let from = 0;
      const upTo = (at: number) => {
        // One character past the longest is enough to know it is no citation.
        if (inner !== undefined && inner.length <= MAX_INNER)
          inner += piece.slice(from, Math.min(at, from + MAX_INNER + 1));
        from = at + 1;
      };
      for (const m of piece.matchAll(/[[\]\n]/g)) {
        upTo(m.index);
        if (m[0] === "]" && inner !== undefined) bracket(inner);
        inner = m[0] === "[" ? "" : undefined;
      }
      upTo(piece.length);
    },
    result: (): CheckedCitation[] => [
      ...[...verified].map((item_id) => ({ item_id, verified: true })),
      ...[...unverified].map((item_id) => ({ item_id, verified: false })),
    ],
  };
}

/** What the gateway adds to a reply: its metadata, given how the reply went. */
export type MetaOf = (reply: Pick<Meta, "complete" | "citations" | "withheld">) => Meta;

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
  /** Resolves after so many ms, or never once `signal` is aborted. */
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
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
function once(all: readonly CheckedCitation[]): CheckedCitation[] {
  const out = new Map<string, CheckedCitation>();
  for (const c of all) if (c.verified || !out.has(c.item_id)) out.set(c.item_id, c);
  return [...out.values()];
}

/** The last events of a stream: what the gateway says of it, and how it ended. */
function* ending(chunk: Json, whole: boolean, failure: Failure | undefined): Generator<OutEvent> {
  yield { chunk: { ...chunk, choices: [{ index: 0, delta: {}, finish_reason: null }] } };
  if (whole) yield "done";
  else yield { chunk: failure ?? cutError(undefined) };
}

export async function* annotateStream(
  pieces: AsyncIterable<string>,
  evidence: CitationEvidence,
  ctx: ReplyContext,
): AsyncGenerator<OutEvent, void, undefined> {
  const { redactor } = ctx;
  const scans = new Map<number, ReturnType<typeof citationScan>>();
  const finishes = new Finishes();
  const texts = heldTexts(redactor);
  let named: Json = {};
  let whole = false;
  let failure: Failure | undefined;
  /** The citations are read from what the caller is sent, never from what the upstream wrote. */
  const scan = (index: number, delta: Json | undefined) => {
    if (typeof delta?.content !== "string") return;
    let s = scans.get(index);
    if (s === undefined) {
      s = citationScan(evidence);
      scans.set(index, s);
    }
    s.push(delta.content);
  };
  const own = (index: number, delta: Json): OutEvent => {
    scan(index, delta);
    return {
      chunk: {
        ...envelopeOf(named, ctx.envelope),
        object: "chat.completion.chunk",
        choices: [{ index, delta, finish_reason: null }],
      },
    };
  };
  try {
    for await (const { data } of sseEvents(pieces)) {
      if (data === "[DONE]") {
        whole = true;
        break;
      }
      if (data === undefined) {
        yield "waiting";
        continue;
      }
      const chunk = parsed(data);
      if (chunk === undefined) throw malformed("an event that is not a chunk");
      if (chunk.error !== undefined && chunk.error !== null) {
        const said = object(chunk.error)?.message;
        // Redacted before it is shortened, or the cut could leave the key's half.
        failure = errorBody(
          502,
          "upstream_error",
          `the upstream failed during its reply${typeof said === "string" ? `: ${redactor.text(said).slice(0, 2000)}` : ""}`,
        );
        break;
      }
      delete chunk.engram;
      named = chunk;
      for (const { index, choice } of choicesOf(chunk, ctx.n)) {
        const delta = object(choice.delta);
        const last = typeof choice.finish_reason === "string";
        for (const held of texts.pass(index, delta, last)) yield own(index, held);
        scan(index, delta);
        finishes.see(index, choice);
      }
      yield { chunk };
    }
    whole ||= failure === undefined && finishes.all();
  } catch (e) {
    failure = cutError(e);
  }
  for (const r of texts.rest()) yield own(r.index, r.delta);
  const citations = once([...scans.values()].flatMap((s) => s.result()));
  yield* ending(
    {
      ...envelopeOf(named, ctx.envelope),
      object: "chat.completion.chunk",
      engram: ctx.meta({ complete: whole, citations }),
    },
    whole,
    failure,
  );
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

/**
 * strict: why a choice ended, for the caller. A reason is the upstream's own
 * when it is one a client knows, and any other word is not passed on: the
 * reply it came with is withheld, which `content_filter` says.
 */
const FINISH = new Set(["stop", "length", "content_filter", "tool_calls", "function_call"]);
const finishOf = (v: unknown) => (typeof v === "string" && FINISH.has(v) ? v : "content_filter");
/**
 * Whether the model ended a choice itself. A length limit, a filter, a tool
 * it was not offered (strict takes no tools) or no reason at all leaves a
 * part of a reply, whose missing end can deny the rest.
 */
const ended = (reason: unknown) => reason === "stop";
/** A usage block's counts and nothing else. */
function usageOf(v: unknown): Json | undefined {
  const u = object(v);
  if (u === undefined) return undefined;
  const counts = ["prompt_tokens", "completion_tokens", "total_tokens"].filter((k) =>
    Number.isSafeInteger(u[k]),
  );
  return counts.length === 0 ? undefined : Object.fromEntries(counts.map((k) => [k, u[k]]));
}

/** strict's filter with the key taken out of what it reads, however it was split. */
function guarded(filter: ReplyFilter, redactor: Redactor): ReplyFilter {
  const field = redactor.field();
  return {
    push: (piece) => filter.push(field.push(piece)),
    end(whole) {
      filter.push(field.end());
      return filter.end(whole);
    },
  };
}

const later = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done) => {
    const t = setTimeout(done, ms);
    signal.addEventListener("abort", () => clearTimeout(t), { once: true });
  });

/** The items of `from`, and "waiting" each time so many ms went by with none taken for them. */
async function* orWaiting<T>(
  from: AsyncGenerator<T, void, undefined>,
  wait: NonNullable<ReplyContext["wait"]>,
): AsyncGenerator<T | "waiting", void, undefined> {
  const over = new AbortController();
  let beat = wait(WAITING_MS, over.signal);
  try {
    for (;;) {
      const next = from.next();
      for (;;) {
        const first = await Promise.race([next, beat.then(() => "waiting" as const)]);
        if (first !== "waiting") {
          if (first.done === true) return;
          yield first.value;
          break;
        }
        beat = wait(WAITING_MS, over.signal);
        yield "waiting";
      }
    }
  } finally {
    over.abort();
    await from.return();
  }
}

export async function* strictStream(
  pieces: AsyncIterable<string>,
  filterOf: () => ReplyFilter,
  ctx: ReplyContext,
): AsyncGenerator<OutEvent, void, undefined> {
  const filters = new Map<number, ReplyFilter>([[0, guarded(filterOf(), ctx.redactor)]]);
  const reasons = new Map<number, unknown>();
  const finishes = new Finishes();
  let usage: Json | undefined;
  let whole = false;
  let failure: Failure | undefined;
  const chunk = (index: number, delta: Json, finish: string | null): OutEvent => ({
    chunk: {
      ...ctx.envelope,
      object: "chat.completion.chunk",
      choices: [{ index, delta, finish_reason: finish }],
    },
  });
  try {
    for await (const event of orWaiting(sseEvents(pieces), ctx.wait ?? later)) {
      if (event === "waiting") {
        yield event;
        continue;
      }
      const { data } = event;
      if (data === undefined) continue;
      if (data === "[DONE]") {
        whole = true;
        break;
      }
      const from = parsed(data);
      if (from === undefined) throw malformed("an event that is not a chunk");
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
        if (typeof choice.finish_reason === "string") reasons.set(index, choice.finish_reason);
        const content = object(choice.delta)?.content;
        if (typeof content === "string") filter.push(content);
      }
    }
    whole ||= failure === undefined && finishes.all();
  } catch (e) {
    failure = cutError(e);
  }
  const answers = [...filters].map(([index, filter]) => ({
    index,
    ...filter.end(whole && ended(reasons.get(index))),
  }));
  for (const { index, text, withheld } of answers) {
    yield chunk(index, { role: "assistant", content: text }, null);
    if (whole)
      yield chunk(
        index,
        {},
        withheld === "nothing_released" ? "stop" : finishOf(reasons.get(index)),
      );
  }
  yield* ending(
    {
      ...ctx.envelope,
      object: "chat.completion.chunk",
      ...(usage === undefined ? {} : { usage }),
      engram: ctx.meta({ complete: whole, ...reportOf(answers) }),
    },
    whole,
    failure,
  );
}

/** What was decided of a reply's choices, together: the first reason one was withheld for. */
function reportOf(answers: readonly { cited: readonly string[]; withheld: Withheld | null }[]) {
  return {
    citations: once(
      answers.flatMap((a) => a.cited.map((item_id) => ({ item_id, verified: true }))),
    ),
    withheld: answers.find((a) => a.withheld !== null)?.withheld ?? null,
  };
}

/** A whole reply read to its end; UpstreamCut when it is cut, too large or not a completion. */
export async function readReply(pieces: AsyncIterable<string>): Promise<Json> {
  const all: string[] = [];
  let length = 0;
  for await (const piece of pieces) {
    all.push(piece);
    length += piece.length;
    if (length > MAX_REPLY_CHARS)
      throw new UpstreamCut("upstream_too_large", "the upstream's reply is too large");
  }
  const value = parsed(all.join(""));
  if (value === undefined || !Array.isArray(value.choices))
    throw new UpstreamCut("upstream_cut", "the upstream's reply is not a whole chat completion");
  return value;
}

/** The upstream's reply with the gateway's `engram` field in place of any of its own. */
export function annotateReply(
  reply: Json,
  evidence: CitationEvidence,
  ctx: Pick<ReplyContext, "meta" | "n" | "redactor">,
): Json {
  const clean = ctx.redactor.value(reply);
  const citations = choicesOf(clean, ctx.n).flatMap(({ choice }) => {
    const content = object(choice.message)?.content;
    const scan = citationScan(evidence);
    if (typeof content === "string") scan.push(content);
    return scan.result();
  });
  const { engram: _forged, ...rest } = clean;
  return { ...rest, engram: ctx.meta({ complete: true, citations: once(citations) }) };
}

/** A reply of the gateway's own, its prose filtered. */
export function strictReply(
  reply: Json,
  filterOf: () => ReplyFilter,
  ctx: Pick<ReplyContext, "meta" | "envelope" | "n" | "redactor">,
): Json {
  const from = choicesOf(reply, ctx.n);
  const answers = (from.length === 0 ? [{ index: 0, choice: {} as Json }] : from).map(
    ({ index, choice }) => {
      const filter = guarded(filterOf(), ctx.redactor);
      const said = object(choice.message)?.content;
      if (typeof said === "string") filter.push(said);
      const answer = filter.end(ended(choice.finish_reason));
      const none = answer.withheld === "nothing_released";
      return { index, finish: none ? "stop" : finishOf(choice.finish_reason), ...answer };
    },
  );
  const usage = usageOf(reply.usage);
  return {
    ...ctx.envelope,
    object: "chat.completion",
    choices: answers.map(({ index, text, finish }) => ({
      index,
      message: { role: "assistant", content: text },
      finish_reason: finish,
    })),
    ...(usage === undefined ? {} : { usage }),
    engram: ctx.meta({ complete: true, ...reportOf(answers) }),
  };
}

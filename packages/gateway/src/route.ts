// The request (card GV36): what POST /v1/chat/completions takes, and what is
// forwarded. The shape is the one packages/model's cassette proxy reads (a
// model, messages with roles, content as text or parts), restated here since
// that package reaches pi and this one must not. What the gateway does not
// know it forwards as it came: the forwarded body is the caller's own bytes
// but for two kinds of splice (json.ts): the memory message, put after the
// leading system messages, and each string holding a memory tag opener, which
// is defused as @engram/ai-sdk's middleware defuses one, so no opener that
// packages/tag knows, wherever in the request it is, can pass as the
// released memory's.
import { neutraliseAcross, neutraliseEntities } from "@engram/tag";
import { GatewayError } from "./errors.ts";
import {
  type ArrayNode,
  type JsonNode,
  JsonRefused,
  member,
  readJson,
  type Splice,
  type StringNode,
  splice,
} from "./json.ts";

/** `annotate` passes the reply with its citations checked; `strict` shows only parts whose every sentence cites a released item. */
export const MODES = ["annotate", "strict"] as const;
export type Mode = (typeof MODES)[number];

/** The largest request body read, in bytes: a chat may carry images as data URLs. */
export const MAX_REQUEST_BYTES = 16 * 1024 * 1024;

/** The headers a caller may send about its guard. */
export const HEADERS = {
  /** Who will see or hear the answer: actor ids, comma-separated (card GV34). */
  audience: "x-engram-audience",
  /** Why the context is wanted: one of the policy's purposes (card GV10). */
  purpose: "x-engram-purpose",
  /** `strict` tightens an annotate gateway for one request; nothing loosens a strict one. */
  mode: "x-engram-mode",
} as const;

const bad = (message: string, param?: string) =>
  new GatewayError(400, "invalid_request", message, param === undefined ? {} : { param });

/** A chat-completions request, read. */
export interface ChatRequest {
  text: string;
  root: JsonNode;
  messages: ArrayNode;
  model: string;
  stream: boolean;
  /** How many replies it asks for; no upstream may send another. */
  n: number;
  /** The last user message's text; undefined when it has none, and then there is nothing to guard. */
  question: string | undefined;
}

/** Whether a message part holds text a model reads run on with its neighbour's. */
const textOf = (part: JsonNode): StringNode | undefined => {
  const type = member(part, "type");
  const text = member(part, "text");
  return type?.kind === "string" && type.value === "text" && text?.kind === "string"
    ? text
    : undefined;
};

/** The text of the last user message, its text parts joined by newlines. */
function questionOf(messages: ArrayNode): string | undefined {
  for (const m of [...messages.items].reverse()) {
    if (roleOf(m) !== "user") continue;
    const content = member(m, "content");
    const text =
      content?.kind === "string"
        ? content.value
        : content?.kind === "array"
          ? content.items.flatMap((p) => textOf(p)?.value ?? []).join("\n")
          : "";
    return text.trim() === "" ? undefined : text.trim();
  }
  return undefined;
}

const roleOf = (message: JsonNode): string | undefined => {
  const role = member(message, "role");
  return role?.kind === "string" ? role.value : undefined;
};

/** The request a body holds; a GatewayError (400) naming what is wrong with one it will not take. */
export function readRequest(bytes: Uint8Array): ChatRequest {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw bad("the body is not UTF-8");
  }
  let root: JsonNode;
  try {
    root = readJson(text);
  } catch (e) {
    if (e instanceof JsonRefused) throw bad(e.message);
    throw e;
  }
  if (root.kind !== "object") throw bad("the body must be a JSON object");
  const model = member(root, "model");
  if (model?.kind !== "string" || model.value === "")
    throw bad("model must be a non-empty string", "model");
  const messages = member(root, "messages");
  if (messages?.kind !== "array" || messages.items.length === 0)
    throw bad("messages must be a non-empty array", "messages");
  for (const [i, m] of messages.items.entries()) {
    if (roleOf(m) === undefined) throw bad(`message ${i} has no role`, `messages.${i}.role`);
    const content = member(m, "content");
    if (content?.kind === "object" || (content?.kind === "scalar" && content.value !== null))
      throw bad(
        `message ${i}'s content must be text, a list of parts or null`,
        `messages.${i}.content`,
      );
  }
  const stream = member(root, "stream");
  if (stream !== undefined && (stream.kind !== "scalar" || typeof stream.value === "number"))
    throw bad("stream must be true or false", "stream");
  const n = member(root, "n");
  const replies = n?.kind === "scalar" ? (n.value ?? 1) : n === undefined ? 1 : undefined;
  if (!Number.isInteger(replies) || Number(replies) < 1 || Number(replies) > MAX_N)
    throw bad(`n must be a whole number from 1 to ${MAX_N}`, "n");
  return {
    text,
    root,
    messages,
    model: model.value,
    stream: stream?.value === true,
    n: replies as number,
    question: questionOf(messages),
  };
}

/**
 * What a strict request may not ask for: a reply that is not prose in the
 * message's content cannot be checked sentence by sentence, and a log
 * probability repeats the tokens of a sentence the filter replaced.
 */
export function checkStrict(request: ChatRequest): void {
  const given = (name: string) => {
    const v = member(request.root, name);
    return v === undefined || (v.kind === "scalar" && (v.value === null || v.value === false))
      ? undefined
      : v;
  };
  const refuse = (name: string) => {
    throw bad(
      `strict mode checks the reply's prose sentence by sentence, so it takes no ${name}; send this request without it, or through a gateway in annotate mode`,
      name,
    );
  };
  for (const name of ["tools", "functions", "logprobs", "top_logprobs", "audio"])
    if (given(name) !== undefined) refuse(name);
  const modalities = given("modalities");
  if (
    modalities !== undefined &&
    !(
      modalities.kind === "array" &&
      modalities.items.every((m) => m.kind === "string" && m.value === "text")
    )
  )
    refuse("modalities");
  const format = given("response_format");
  const type = member(format, "type");
  if (format !== undefined && !(type?.kind === "string" && type.value === "text"))
    refuse("response_format");
}

/** The most replies one request may ask for: OpenAI's own bound. */
const MAX_N = 128;

/** Every string of `node`, names included. */
function* strings(node: JsonNode): Generator<StringNode> {
  if (node.kind === "string") yield node;
  else if (node.kind === "array") for (const i of node.items) yield* strings(i);
  else if (node.kind === "object")
    for (const m of node.members) {
      yield m.key;
      yield* strings(m.value);
    }
}

/**
 * The splices that defuse every memory tag opener in the request: each string
 * on its own, and each run of a message's consecutive text parts as the one
 * text a model reads it as, so an opener split between two parts
 * is defused too. A signed reasoning block is no exception: one holding an
 * opener is changed, and its provider may refuse it. An opener is what
 * packages/tag says one is, `<`, its look-alikes and its character
 * references before the word `engram`; a word written to look like that one
 * (a Cyrillic letter in it) is left as it is.
 */
function defusing(request: ChatRequest): Splice[] {
  const changed = new Map<StringNode, string>();
  for (const s of strings(request.root)) {
    const safe = neutraliseEntities(s.value);
    if (safe !== s.value) changed.set(s, safe);
  }
  for (const m of request.messages.items) {
    const content = member(m, "content");
    if (content?.kind !== "array") continue;
    let run: StringNode[] = [];
    const close = () => {
      if (run.length > 1)
        for (const [i, safe] of neutraliseAcross(run.map((n) => n.value)).entries()) {
          const node = run[i] as StringNode;
          if (safe !== node.value) changed.set(node, safe);
        }
      run = [];
    };
    for (const part of content.items) {
      const text = textOf(part);
      if (text === undefined) close();
      else run.push(text);
    }
    close();
  }
  return [...changed].map(([n, safe]) => ({
    start: n.start,
    end: n.end,
    text: JSON.stringify(safe),
  }));
}

/** The body to forward: the caller's bytes, defused, with `memory` as a system message after the leading ones. */
export function forwarded(request: ChatRequest, memory: string | undefined): string {
  const splices = defusing(request);
  if (memory !== undefined) {
    const { items } = request.messages;
    const text = JSON.stringify({ role: "system", content: memory });
    const lead = items.findIndex((m) => !["system", "developer"].includes(roleOf(m) ?? ""));
    const next = items[lead];
    if (next !== undefined) splices.push({ start: next.start, end: next.start, text: `${text},` });
    else {
      const last = (items.at(-1) as JsonNode).end;
      splices.push({ start: last, end: last, text: `,${text}` });
    }
  }
  return splice(request.text, splices);
}

/** The audience header's ids; undefined when it is absent, an error when it names no one or leaves a gap. */
export function audienceOf(header: string | null): string[] | undefined {
  if (header === null) return undefined;
  const ids = header.split(",").map((s) => s.trim());
  if (ids.some((id) => id === ""))
    throw bad(
      `${HEADERS.audience} must list actor ids separated by commas; an empty one would protect no one`,
      HEADERS.audience,
    );
  return ids;
}

/** The mode of one request: the gateway's, or strict when the caller asks for it. */
export function modeOf(header: string | null, gateway: Mode): Mode {
  if (header === null || header === gateway) return gateway;
  if (header === "strict") return "strict";
  throw bad(
    header === "annotate"
      ? "this gateway runs in strict mode, which a request cannot loosen"
      : `${HEADERS.mode} must be annotate or strict`,
    HEADERS.mode,
  );
}

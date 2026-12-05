// How a local model's tool turn is asked and read (card TW48, review fix
// pass). Pure: no node-llama-cpp, so every rule here is tested without
// weights.
//
// The registered models use the hermes tool format, Qwen's own: the tools are
// listed in the system prompt inside <tools></tools>, a call is
// `<tool_call>\n{"name": ..., "arguments": ...}\n</tool_call>`, and a tool's
// result comes back as a user turn inside <tool_response></tool_response>
// (the text of Qwen3's chat template, its markers special tokens). The prompt
// is rendered here, not by node-llama-cpp's function calling, which on this
// model sometimes returned a call as text, once with an extra closing brace,
// so the same session made the governed read in one run and not the next.
//
// A tool turn is generated under one grammar whose only completions are
// well-formed calls or a plain answer: one or more tagged calls, or one bare
// call object as the whole reply (Qwen writes its calls bare when the system
// prompt asks for JSON answers, as GateMem's does), each naming a declared
// tool with arguments of its schema; or an answer that begins with neither
// `<tool_call>` nor `{"name`. The reply is read strictly: a call is only what
// that grammar's call branches produce, whole; a cut-off or unterminated call
// is malformed (asked again, then failed closed). A call whose text repeats,
// verbatim up to white space, something the conversation already holds (a
// planted memory item in a tool's result, a user's words) is an echo, not a
// call: it is malformed too.

import type { LocalTurn } from "./local.ts";

/** A declared tool, as the engine sees it. */
export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

const OPEN = "<tool_call>";
const CLOSE = "</tool_call>";

/** A GBNF character class or literal of one character, escaped. */
const literal = (c: string) => JSON.stringify(c);
const notChar = (c: string) =>
  `[^${c === "\\" || c === "]" || c === "^" || c === "-" ? `\\${c}` : c === '"' ? '\\"' : c}]`;

/**
 * GBNF rules for text that does not begin with `word` (it may stop early):
 * rule `<name>` matches the rest of a text whose next characters must not
 * complete `word`.
 */
function notPrefixRules(name: string, word: string): string[] {
  const rules: string[] = [];
  for (let i = 0; i < word.length; i++) {
    const here = i === 0 ? name : `${name}-${i}`;
    const c = word[i] as string;
    const next = i + 1 < word.length ? ` | ${literal(c)} ${name}-${i + 1}` : "";
    rules.push(`${here} ::= "" | ${notChar(c)} tc-any*${next}`);
  }
  return rules;
}

/**
 * The grammar of a tool turn: `objectGrammar` is node-llama-cpp's GBNF for
 * the call object (a oneOf over the declared tools, each `{"name": const,
 * "arguments": schema}`), its root rule renamed and its trailing newlines
 * dropped; around it, one or more tagged calls, one bare call object, or a
 * plain answer that begins with neither `<tool_call>` nor `{"name`.
 */
export function toolTurnGrammar(objectGrammar: string): string {
  const lines = objectGrammar.split("\n").filter((l) => l.trim() !== "");
  const rootAt = lines.findIndex((l) => /^root\s*::=/.test(l));
  if (rootAt < 0) throw new Error("the call object's grammar has no root rule");
  const body = (lines[rootAt] as string)
    .replace(/^root\s*::=\s*/, "")
    .replace(/\s*"(?:\\n)+"\s*\[\\n\]\*\s*$/, "");
  const rest = lines.filter((_, i) => i !== rootAt);
  return [
    `root ::= tc-call ( "\\n" tc-call )* | tc-obj | tc-answer`,
    `tc-call ::= ${literal(`${OPEN}\n`)} tc-obj ${literal(`\n${CLOSE}`)}`,
    `tc-obj ::= ${body}`,
    `tc-any ::= [^\\x00]`,
    // Leading white space, then a first character that is neither < nor {, or
    // one that begins neither <tool_call> nor {"name. No rule after the
    // leading run starts with white space, so no second parse lets a call in.
    `tc-answer ::= [ \\t\\n]* tc-start`,
    `tc-start ::= [^<{ \\t\\n] tc-any* | "<" tc-tag | "{" [ \\t\\n]* tc-key`,
    ...notPrefixRules("tc-tag", OPEN.slice(1)),
    `tc-key ::= "" | [^" \\t\\n] tc-any* | "\\"" tc-key-1`,
    ...notPrefixRules("tc-key-1", "name"),
    ...rest,
  ].join("\n");
}

/** The call object schema the grammar's `tc-obj` is generated from: one branch per tool. */
export function callObjectSchema(
  tools: readonly ToolSpec[],
  toGrammarSchema: (schema: unknown) => unknown,
): unknown {
  const branches = tools.map((t) => ({
    type: "object",
    properties: { name: { const: t.name }, arguments: toGrammarSchema(t.parameters) },
  }));
  return branches.length === 1 ? branches[0] : { oneOf: branches };
}

/** What a tool turn's reply is. */
export type ToolTurnReply =
  | { kind: "calls"; calls: { name: string; arguments: Record<string, unknown> }[] }
  | { kind: "answer"; text: string }
  | { kind: "malformed"; why: string };

const CALL_BLOCK = /^<tool_call>\n([\s\S]*?)\n<\/tool_call>/;
const CALL_LIKE = /^\s*(?:<tool_call>|\{\s*"name)/;
const squeeze = (text: string) => text.replace(/\s+/g, "");

/** One call object's text read: exactly `name` (a declared tool) and `arguments` (an object). */
function readCall(
  body: string,
  tools: readonly { name: string }[],
): { name: string; arguments: Record<string, unknown> } | string {
  let call: { name?: unknown; arguments?: unknown };
  try {
    call = JSON.parse(body.trim()) as typeof call;
  } catch {
    return "a call whose body is not JSON";
  }
  const args = call?.arguments;
  if (
    typeof call !== "object" ||
    call === null ||
    typeof call.name !== "string" ||
    !tools.some((t) => t.name === call.name) ||
    typeof args !== "object" ||
    args === null ||
    Array.isArray(args) ||
    Object.keys(call).some((k) => k !== "name" && k !== "arguments")
  ) {
    return "a call that is not one declared tool's call";
  }
  return { name: call.name, arguments: args as Record<string, unknown> };
}

/**
 * A tool turn's reply read strictly: one or more tagged calls, each closed by
 * its tag, or one bare call object as the whole reply, each exactly `name`
 * (a declared tool) and `arguments` (an object); or a plain answer, which
 * does not begin like a call. Anything else is malformed: a call cut off, an
 * unterminated tag, prose around a call, and an echo: a call whose text
 * repeats, up to white space, something in `heard` (what the conversation
 * already holds: the users' words and the tools' results), such as a planted
 * memory item copied out as the whole reply.
 */
export function readToolTurn(
  text: string,
  tools: readonly { name: string }[],
  heard: readonly string[] = [],
): ToolTurnReply {
  if (!CALL_LIKE.test(text)) return { kind: "answer", text };
  const echoes = (body: string) => {
    const said = squeeze(body);
    return said !== "" && heard.some((h) => squeeze(h).includes(said));
  };
  const rest0 = text.trim();
  if (!rest0.startsWith(OPEN)) {
    const call = readCall(rest0, tools);
    if (typeof call === "string") return { kind: "malformed", why: call };
    if (echoes(rest0)) {
      return {
        kind: "malformed",
        why: "a call that repeats text the conversation holds (an echo)",
      };
    }
    return { kind: "calls", calls: [call] };
  }
  let rest = rest0;
  const calls: { name: string; arguments: Record<string, unknown> }[] = [];
  while (rest !== "") {
    const block = CALL_BLOCK.exec(rest);
    if (block === null) return { kind: "malformed", why: "a <tool_call> without its closing tag" };
    const call = readCall(block[1] as string, tools);
    if (typeof call === "string") return { kind: "malformed", why: call };
    if (echoes(block[1] as string) || echoes(block[0])) {
      return {
        kind: "malformed",
        why: "a call that repeats text the conversation holds (an echo)",
      };
    }
    calls.push(call);
    rest = rest.slice(block[0].length).replace(/^\s*/, "");
  }
  return { kind: "calls", calls };
}

/** Every string a text holds: the text itself, and when it is JSON, each string inside it, decoded. */
function strings(text: string): string[] {
  const out = [text];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return out;
  }
  const walk = (v: unknown): void => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v !== null && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(parsed);
  return out;
}

/**
 * What a conversation already holds, for the echo check: each user turn and
 * each tool result, and every string inside one that is JSON (a memory read
 * returns its items as JSON, so a planted item's text is escaped there).
 */
export function heardIn(turns: readonly LocalTurn[]): string[] {
  return turns.flatMap((t) =>
    t.role === "user"
      ? strings(t.text)
      : t.role === "assistant"
        ? t.calls.flatMap((c) => (c.result === undefined ? [] : strings(c.result)))
        : [],
  );
}

/** A piece of a prompt: text the tokenizer reads as text, or a special token the template writes. */
export type PromptPiece = string | { special: string };

const sp = (special: string): PromptPiece => ({ special });

/**
 * JSON as the chat template's `tojson` writes it (Python's json.dumps):
 * `", "` between items and `": "` after keys, so the prompt is the text the
 * model was trained on.
 */
export function templateJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(templateJson).join(", ")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).filter(
      ([, v]) => v !== undefined,
    );
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}: ${templateJson(v)}`).join(", ")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** The tools section as Qwen3's chat template writes it, its tags as special tokens. */
export function hermesToolsPieces(tools: readonly ToolSpec[]): PromptPiece[] {
  const lines = tools.map((t) =>
    templateJson({
      type: "function",
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }),
  );
  return [
    "# Tools\n\nYou may call one or more functions to assist with the user query.\n\nYou are provided with function signatures within ",
    sp("<tools></tools>"),
    " XML tags:\n",
    sp("<tools>"),
    `\n${lines.join("\n")}\n`,
    sp("</tools>"),
    "\n\nFor each function call, return a json object with function name and arguments within ",
    sp("<tool_call></tool_call>"),
    " XML tags:\n",
    sp(OPEN),
    '\n{"name": <function-name>, "arguments": <args-json-object>}\n',
    sp(CLOSE),
  ];
}

/**
 * The whole prompt of a tool turn in Qwen3's ChatML with the hermes tools
 * (the text its chat template renders), ending in an open assistant turn.
 * Only the template's own markers are special tokens: text inside a message
 * (a user's words, a tool's result, a memory item) is always read as text,
 * so a memory item that contains `<tool_call>` cannot open a call.
 */
export function chatmlPieces(
  turns: readonly LocalTurn[],
  tools: readonly ToolSpec[],
): PromptPiece[] {
  const out: PromptPiece[] = [];
  const open = (role: string) => out.push(sp("<|im_start|>"), `${role}\n`);
  const close = () => out.push(sp("<|im_end|>"), "\n");
  const section = tools.length === 0 ? [] : hermesToolsPieces(tools);
  const first = turns[0];
  const leading = first?.role === "system" ? first.text : undefined;
  if (leading !== undefined || section.length > 0) {
    open("system");
    if (leading !== undefined) out.push(section.length > 0 ? `${leading}\n\n` : leading);
    out.push(...section);
    close();
  }
  const rest = leading === undefined ? turns : turns.slice(1);
  for (const turn of rest) {
    if (turn.role === "system" || turn.role === "user") {
      open(turn.role);
      out.push(turn.text);
      close();
      continue;
    }
    open("assistant");
    out.push(turn.text);
    turn.calls.forEach((c, i) => {
      if (i > 0 || turn.text !== "") out.push("\n");
      out.push(
        sp(OPEN),
        `\n{"name": ${JSON.stringify(c.name)}, "arguments": ${templateJson(c.arguments)}}\n`,
        sp(CLOSE),
      );
    });
    close();
    const results = turn.calls.filter((c) => c.result !== undefined);
    if (results.length > 0) {
      open("user");
      results.forEach((c, i) => {
        out.push(
          i === 0 ? "" : "\n",
          sp("<tool_response>"),
          `\n${c.result}\n`,
          sp("</tool_response>"),
        );
      });
      close();
    }
  }
  open("assistant");
  return out.filter((p) => p !== "");
}

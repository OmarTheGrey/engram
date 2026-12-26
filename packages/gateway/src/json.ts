// A JSON text read with the place of every value in it (card GV36), so the
// gateway can put one message into a request and defuse a string in it while
// every other byte of the caller's stays as it was sent. JSON.parse checks the
// text first; this reader then only finds places. A name given twice in one
// object is refused: two readers of one text could take different ones, and
// the gateway would then have guarded a request the upstream did not get.

/** The deepest nesting read; deeper text is refused rather than recursed into. */
export const MAX_DEPTH = 100;

interface Span {
  /** The offset of the value's first character, and one past its last. */
  start: number;
  end: number;
}
export type StringNode = Span & { kind: "string"; value: string };
export type ObjectNode = Span & { kind: "object"; members: { key: StringNode; value: JsonNode }[] };
export type ArrayNode = Span & { kind: "array"; items: JsonNode[] };
/** A number, true, false or null, as JSON.parse reads it. */
export type ScalarNode = Span & { kind: "scalar"; value: number | boolean | null };
export type JsonNode = StringNode | ObjectNode | ArrayNode | ScalarNode;

/** A text the gateway will not read as a request. */
export class JsonRefused extends Error {}

/** `text` as nodes with their places; JsonRefused when it is not JSON, repeats a name or nests too deep. */
export function readJson(text: string): JsonNode {
  try {
    JSON.parse(text);
  } catch {
    throw new JsonRefused("the body is not JSON");
  }
  let at = 0;
  const space = () => {
    while (at < text.length && " \t\n\r".includes(text[at] as string)) at++;
  };
  const string = (): StringNode => {
    const start = at;
    at++;
    while (text[at] !== '"') at += text[at] === "\\" ? 2 : 1;
    at++;
    return { kind: "string", start, end: at, value: JSON.parse(text.slice(start, at)) as string };
  };
  const value = (depth: number): JsonNode => {
    if (depth > MAX_DEPTH) throw new JsonRefused(`the body nests deeper than ${MAX_DEPTH} levels`);
    space();
    const start = at;
    const c = text[at];
    if (c === '"') return string();
    if (c === "{") {
      const members: ObjectNode["members"] = [];
      const names = new Set<string>();
      at++;
      space();
      while (text[at] !== "}") {
        const key = string();
        if (names.has(key.value))
          throw new JsonRefused(
            `the body gives ${JSON.stringify(key.value.slice(0, 80))} twice in one object`,
          );
        names.add(key.value);
        space();
        at++; // the colon
        members.push({ key, value: value(depth + 1) });
        space();
        if (text[at] === ",") at++;
        space();
      }
      at++;
      return { kind: "object", start, end: at, members };
    }
    if (c === "[") {
      const items: JsonNode[] = [];
      at++;
      space();
      while (text[at] !== "]") {
        items.push(value(depth + 1));
        space();
        if (text[at] === ",") at++;
        space();
      }
      at++;
      return { kind: "array", start, end: at, items };
    }
    while (at < text.length && !" \t\n\r,]}".includes(text[at] as string)) at++;
    return {
      kind: "scalar",
      start,
      end: at,
      value: JSON.parse(text.slice(start, at)) as number | boolean | null,
    };
  };
  return value(0);
}

/** An object's member by name, or undefined. */
export const member = (node: JsonNode | undefined, name: string): JsonNode | undefined =>
  node?.kind === "object" ? node.members.find((m) => m.key.value === name)?.value : undefined;

/** One replacement of the characters from `start` to `end` by `text`; an insertion when they are equal. */
export interface Splice extends Span {
  text: string;
}

/** `text` with every splice made; they may be given in any order and must not overlap. */
export function splice(text: string, splices: readonly Splice[]): string {
  let out = "";
  let at = 0;
  for (const s of [...splices].sort((a, b) => a.start - b.start || a.end - b.end)) {
    out += text.slice(at, s.start) + s.text;
    at = s.end;
  }
  return out + text.slice(at);
}

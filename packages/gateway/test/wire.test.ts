// What an upstream sends, read and cleaned (card GV36's review, B3 and B4):
// a line of a stream ends at CR LF, LF or CR however the text is cut, each
// character is read once, and the upstream's key is taken out of a field's
// text however it is cut.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { HOLD, REDACTED, redactorOf } from "../src/redact.ts";
import { dataLine, type ReadSteps, type SseEvent, sseEvents, writeEvent } from "../src/sse.ts";

async function* from(pieces: readonly string[]) {
  yield* pieces;
}
async function read(pieces: readonly string[], steps?: ReadSteps) {
  const out: SseEvent[] = [];
  for await (const e of sseEvents(from(pieces), steps)) out.push(e);
  return out;
}
/** `text` cut into pieces of the sizes given, in turn. */
function cut(text: string, sizes: readonly number[]): string[] {
  const out: string[] = [];
  for (let at = 0, i = 0; at < text.length; i++) {
    const n = sizes[i % sizes.length] as number;
    out.push(text.slice(at, at + n));
    at += n;
  }
  return out;
}
const sizes = fc.array(fc.integer({ min: 1, max: 9 }), { minLength: 1, maxLength: 12 });

describe("server-sent events", () => {
  it("reads the same events whichever line end is used, mixed, and however the text is cut", async () => {
    const line = fc.constantFrom(
      "data: a",
      "data:b",
      "data",
      ": note",
      "event: x",
      "id",
      "data: {}",
    );
    const end = fc.constantFrom("\n", "\r", "\r\n");
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.array(fc.tuple(line, end), { minLength: 1, maxLength: 4 }), { maxLength: 4 }),
        fc.array(end, { minLength: 4, maxLength: 4 }),
        sizes,
        async (blocks, blank, at) => {
          // A CR and an LF side by side are one line end, so a blank line after a CR is a CR.
          const text = blocks
            .map((b, i) => {
              const body = b.map(([l, e]) => l + e).join("");
              const gap = blank[i] as string;
              return body + (body.endsWith("\r") && gap === "\n" ? "\r" : gap);
            })
            .join("");
          const want = blocks.map((b) => b.map(([l]) => l));
          expect((await read(cut(text, at))).map((e) => e.lines)).toEqual(want);
        },
      ),
      { seed: 36, numRuns: 1000 },
    );
  });

  it("sees a field written after a lone CR, and writes it out as the line it is", async () => {
    const [e] = await read(['data: {"a":1}\rdata: {"engram":{}}\r\r']);
    expect(e?.data).toBe('{"a":1}\n{"engram":{}}');
    expect(writeEvent(e?.lines ?? [])).toBe('data: {"a":1}\ndata: {"engram":{}}\n\n');
    expect(await read(["\ufeffdata: x\n\n"])).toEqual([{ lines: ["data: x"], data: "x" }]);
    expect(await read(["data: cut off\n"])).toEqual([]);
    const other = dataLine(JSON.stringify("a\u2028b\u2029c\u0085d"));
    expect(other).toMatch(/^[\x20-\x7e]+$/);
    expect(JSON.parse(other.slice(6))).toBe("a\u2028b\u2029c\u0085d");
  });

  it("reads each character once, a long event in small pieces included", async () => {
    const steps = async (n: number) => {
      const s = { n: 0 };
      await read(cut(`data: ${"x".repeat(n)}\n\n`, [3]), s);
      return s.n;
    };
    const small = await steps(4096);
    expect(await steps(8 * 4096)).toBeLessThanOrEqual(8.1 * small + 16);
  });
});

describe("the upstream's key", () => {
  const KEY = "sk-sk-aab-aabaab9";
  const r = redactorOf(KEY);
  const piece = fc.constantFrom(
    KEY,
    "sk-",
    "sk-sk-",
    "aab",
    "a",
    "-",
    "9",
    KEY.slice(0, 11),
    "é😀 ",
  );

  it("is taken out of a field whatever pieces it comes in, all but what is too short to hold", () => {
    fc.assert(
      fc.property(
        fc.array(piece, { maxLength: 12 }).map((p) => p.join("")),
        sizes,
        (text, at) => {
          const f = r.field();
          const out =
            cut(text, at)
              .map((p) => f.push(p))
              .join("") + f.end();
          expect(out).not.toContain(KEY);
          expect(out).not.toContain(KEY.slice(HOLD - 1));
          // Nothing else is lost: with the shown beginnings put back, it is the whole text's redaction.
          const bare = (s: string) => s.replace(new RegExp(`s?k?-?${"\\*".repeat(3)}`, "g"), "#");
          if (!text.includes(KEY)) expect(out).toBe(text);
          else expect(bare(out).length).toBeLessThanOrEqual(bare(r.text(text)).length + 3);
          expect(r.text(text)).not.toContain(KEY);
        },
      ),
      { seed: 36, numRuns: 5000 },
    );
  });

  it("is held back at a piece's end, and let go when the next piece is another word", () => {
    const f = r.field();
    expect(f.push("the sk-sk")).toBe("the ");
    expect(f.push("ate")).toBe("sk-skate");
    expect(f.push("sk-sk-aa")).toBe("");
    expect(f.end()).toBe("sk-sk-aa");
  });

  it("is taken out of names and nested values, and a value without it is the same object", () => {
    const clean = { a: ["b", { c: 1 }] };
    expect(r.value(clean)).toBe(clean);
    expect(r.value({ [KEY]: [`x${KEY}y`, null, 3] })).toEqual({
      [REDACTED]: [`x${REDACTED}y`, null, 3],
    });
  });

  it("is not looked for when it is absent or as short as a stand-in", () => {
    for (const key of [undefined, "ollama"]) {
      const f = redactorOf(key).field();
      expect(f.push("ask ollama") + f.end()).toBe("ask ollama");
    }
  });
});

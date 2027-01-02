// A model's reply that is one fenced block, read from both ends (card GV66):
// what parseTwinReply gives is what the pattern it replaces gave, that
// pattern kept here word for word as the oracle, on generated replies. That
// no pattern of the module grows faster than its text is
// scripts/test/patterns.test.ts's.
import fc from "fast-check";
import { expect, test } from "vitest";
import { parseTwinReply } from "../src/index.ts";

const FENCED = /^\s*```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n\s*```\s*$/;
/** The answer a reply of JSON holds, or the text itself, as parseTwinReply reads it. */
function answerBefore(text: string): string {
  const body = (FENCED.exec(text)?.[1] ?? text).trim();
  if (body.startsWith("{"))
    try {
      const v: unknown = JSON.parse(body);
      const answer = (v as { answer?: unknown } | null)?.answer;
      if (typeof answer === "string") return answer;
    } catch {
      // not JSON: the text is the answer
    }
  return text.trim();
}

const piece = fc.constantFrom(
  ...["```", "```json", "``", "`", "json", " ", "\t", "\n", "\n", "\r\n", "\r", "\u2028", "\u00a0"],
  ...['{"answer":"a"}', '{"answer":"b"}', "{", "x"],
);
const some = (maxLength: number) => fc.array(piece, { maxLength }).map((p) => p.join(""));

test("a fenced reply is read as the pattern read it", () => {
  let fenced = 0;
  fc.assert(
    fc.property(some(4), some(3), some(4), fc.nat(3), (before, inside, after, shape) => {
      const reply =
        shape === 0
          ? before + inside + after
          : `${shape === 1 ? "" : before}\`\`\`json\n${inside}{"answer":"a"}${after}\n\`\`\`${shape === 2 ? after : ""}`;
      const answer = answerBefore(reply);
      if (answer === "a" || answer === "b") fenced++;
      expect(parseTwinReply(reply).answer, JSON.stringify(reply)).toBe(answer);
    }),
    { seed: 66, numRuns: 60_000 },
  );
  expect(fenced).toBeGreaterThan(5_000);
});

test("blank lines before the closing fence, as many as there are", () => {
  const blank = "\n".repeat(200_000);
  expect(parseTwinReply(`\`\`\`json\n{"answer":"a"}${blank}\`\`\``).answer).toBe("a");
  const open = `\`\`\`json\n{"answer":"a"}${blank}x`;
  expect(parseTwinReply(open).answer).toBe(open);
});

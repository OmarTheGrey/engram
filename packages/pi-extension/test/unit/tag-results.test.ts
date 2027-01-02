// Many results under one tool call's id (card GV66): each message is matched
// with the result a search in the order recorded gave, and how often each
// result is read is counted, so a busy machine can make it neither pass nor
// fail. A model that gave 26,000 calls one id held the session for 25 seconds.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { ProducedResults, type RecallDetails, tagMemoryResults } from "../../src/index.ts";
import type { AgentMessage } from "../../src/vendor/pi-types.ts";

const ME = "person:omar";
const recall = (n: number, filtered = 0): RecallDetails =>
  ({
    read_id: `read-${n}`,
    policy_id: "p/read",
    filtered,
    items: [{ id: `i${n}`, scope: "org", content: `c${n}`, policy_id: "p/read/person" }],
  }) as unknown as RecallDetails;
const message = (toolName: string, text: string, isError: boolean, details: unknown) =>
  ({
    role: "toolResult",
    toolCallId: "one",
    toolName,
    content: [{ type: "text", text }],
    isError,
    details,
    timestamp: 0,
  }) as unknown as AgentMessage;

type Kind = "read" | "text" | "shown";
interface Result {
  kind: Kind;
  tool: string;
  actor: string;
  text: string;
  isError: boolean;
  n: number;
}
const result: fc.Arbitrary<Result> = fc.record({
  kind: fc.constantFrom<Kind>("read", "text", "shown"),
  tool: fc.constantFrom("memory_read", "memory_write"),
  actor: fc.constantFrom(ME, ME, "person:lead"),
  text: fc.constantFrom("a", "b"),
  isError: fc.boolean(),
  n: fc.nat(2),
});

describe("a message is matched with the first result recorded that it equals", () => {
  test("whatever was recorded under its id", () => {
    let matched = 0;
    fc.assert(
      fc.property(fc.array(result, { maxLength: 7 }), result, (all, m) => {
        const record = new ProducedResults();
        for (const [i, r] of all.entries()) {
          if (r.kind === "read") record.addRead("one", r.actor, recall(r.n));
          else if (r.kind === "text") record.addText("one", r.tool, r.actor, r.text, r.isError);
          // What is shown says which of two alike was taken.
          else record.addShown("one", r.tool, r.actor, r.text, `shown ${i}`);
        }
        const tool = m.kind === "read" ? "memory_read" : m.tool;
        const details = m.kind === "read" ? recall(m.n) : {};
        const first = all.findIndex((r) =>
          r.actor !== ME
            ? false
            : r.kind === "read"
              ? tool === "memory_read" && !m.isError && m.kind === "read" && r.n === m.n
              : r.kind === "shown"
                ? r.tool === tool && !m.isError && r.text === m.text
                : r.tool === tool && r.isError === m.isError && r.text === m.text,
        );
        const out = tagMemoryResults([message(tool, m.text, m.isError, details)], record, ME);
        const shown = (out.messages[0] as unknown as { content: { text: string }[] }).content[0]
          ?.text;
        const r = all[first];
        if (r === undefined) {
          expect(out.withheld).toHaveLength(1);
          return;
        }
        matched++;
        expect(out.withheld).toEqual([]);
        if (r.kind === "shown") expect(shown).toBe(`shown ${first}`);
        else if (r.kind === "text") expect(shown).toBe(r.text);
        else expect(shown).toContain(`read-${r.n}`);
      }),
      { seed: 66, numRuns: 30_000 },
    );
    expect(matched).toBeGreaterThan(5_000);
  });

  test("details no JSON holds are no read's", () => {
    const record = new ProducedResults();
    record.addRead("one", ME, recall(1));
    const loop: Record<string, unknown> = { ...recall(1) };
    loop.items = [loop];
    const out = tagMemoryResults([message("memory_read", "", false, loop)], record, ME);
    expect(out.withheld).toHaveLength(1);
  });
});

test("each result is read a few times for a whole context, however many share an id", () => {
  const count = (n: number) => {
    let reads = 0;
    const record = new ProducedResults();
    for (let i = 0; i < n; i++)
      record.addRead("one", ME, {
        ...recall(i),
        get read_id() {
          reads++;
          return `read-${i}`;
        },
      });
    const messages = Array.from({ length: n }, (_, i) =>
      message("memory_read", "", false, recall(n - 1 - i)),
    );
    expect(tagMemoryResults(messages, record, ME).withheld).toEqual([]);
    return reads;
  };
  const [small, large] = [count(200), count(800)];
  expect(large).toBeLessThanOrEqual(4.1 * small);
  expect(large).toBeLessThanOrEqual(8 * 800);
});

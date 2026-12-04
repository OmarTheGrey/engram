// The skill's example parser and outcome classes (card E8.19's second
// review, N4 and N5): a fence naming engram-call in any form but the exact
// one, or a key given twice in a block, fails the parse rather than skipping
// an example; a tool that changes state must name a decision.
import { describe, expect, it } from "vitest";
import { classify, parseCalls } from "./skill-calls.ts";

const F = "```";
const block = (fence: string, close = F, body = "tool: memory_context\nexpect: ok") =>
  `## L\n${fence}\n${body}\n${close}\n`;

describe("parseCalls", () => {
  it("reads the exact fence", () => {
    expect(parseCalls("x.md", block(`${F}engram-call`))[0]?.calls).toHaveLength(1);
  });

  it.each([
    ["a space", `${F} engram-call`],
    ["four backticks", `${F}\`engram-call`],
    ["a title", `${F}engram-call example`],
    ["another case", `${F}Engram-call`],
    ["tildes", "~~~engram-call"],
  ])("refuses a fence with %s", (_what, fence) => {
    expect(() => parseCalls("x.md", block(fence))).toThrow(/exactly/);
  });

  it("refuses a key given twice in one block", () => {
    expect(() =>
      parseCalls(
        "x.md",
        block(`${F}engram-call`, F, "tool: memory_write\nexpect: deny\nexpect: allow"),
      ),
    ).toThrow(/twice/);
  });
});

describe("classify", () => {
  it("requires a decision of a tool that changes state", () => {
    expect(classify({ isError: false, structured: {} }, false)).toBe("no decision");
    expect(classify({ isError: false, structured: { decision: "allow" } }, false)).toBe("allow");
    expect(classify({ isError: false, structured: { event: { decision: "deny" } } }, false)).toBe(
      "deny",
    );
    expect(
      classify(
        { isError: false, structured: { applied: [{ event: { decision: "allow" } }] } },
        false,
      ),
    ).toBe("allow");
    expect(classify({ isError: false, structured: { applied: [] } }, false)).toBe("no decision");
  });

  it("reads a read-only answer as ok, unless it names a decision (memory_check)", () => {
    expect(classify({ isError: false, structured: {} }, true)).toBe("ok");
    expect(classify({ isError: false, structured: { decision: "deny" } }, true)).toBe("deny");
  });
});

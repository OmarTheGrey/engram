// Card GV67: what a surface says of an empty read of several words, judged
// from the query's text alone.
import { describe, expect, test } from "vitest";
import { sentenceReadHint } from "../../../src/plane/read-hint.ts";

describe("sentenceReadHint", () => {
  test("says every word was asked for, for two words or more, the same whatever they are", () => {
    const said = sentenceReadHint("What is the Orion renewal price?");
    expect(said).toMatch(/asks for every word of the query as written/);
    expect(sentenceReadHint("orion  renewal")).toBe(said);
  });

  test("says nothing of one word or none", () => {
    for (const text of [undefined, "", "   ", "orion", " orion "])
      expect(sentenceReadHint(text)).toBeNull();
  });
});

// The texts packages/gateway holds back while the upstream's key may be split
// in them (out.ts JOINED) are the ones pi's own chat-completions client joins
// (card GV36's review): read from that client's source at the version
// installed, since the gateway may not import pi. What the openai library
// joins is tested in packages/gateway/test/out.test.ts, by running it.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { JOINED } from "../../packages/gateway/src/out.ts";

test("every text pi's client joins from a delta is held, and no entry it keeps whole", () => {
  const pi = new URL("../../packages/model/node_modules/@earendil-works/pi-ai/", import.meta.url);
  const source = readFileSync(new URL("dist/api/openai-completions.js", pi), "utf8");
  const named = /OPENAI_COMPLETIONS_REASONING_FIELDS = (\[[^\]]*\])/.exec(source)?.[1] ?? "[]";
  const reasoning = JSON.parse(named) as string[];
  expect(reasoning).toContain("reasoning");
  const details = [...source.matchAll(/lastDetail\.(\w+) \+= detail\.\1/g)].map((m) => m[1]);
  expect(details).toEqual(["text", "summary"]);
  for (const path of [...reasoning, ...details.map((d) => `reasoning_details[].${d}`)])
    expect(JOINED.has(path), path).toBe(true);
  expect(source).toContain("block.text += choice.delta.content");
  expect(source).toContain("+ toolCall.function.arguments");
  expect(source).toContain("+ toolCall.custom.input");
  // Its encrypted entries "remain opaque and discrete".
  expect(JOINED.has("reasoning_details[].data")).toBe(false);
});

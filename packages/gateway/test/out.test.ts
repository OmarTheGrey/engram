// The one way out (card GV36's recheck, N1 to N3): whatever an upstream puts
// where, no byte of the reply holds its key or a line end the gateway did not
// write, the text a client puts together is the upstream's, redacted, however
// it was cut, and no other module of the gateway writes an answer.
import { readdirSync, readFileSync } from "node:fs";
import fc from "fast-check";
import OpenAI from "openai";
import { describe, expect, it } from "vitest";
import { eventText, exit, heldTexts, jsonText } from "../src/out.ts";
import { redactorOf } from "../src/redact.ts";
import { annotateStream, type ReplyContext } from "../src/stream.ts";
import { evidenceOf } from "../src/strict.ts";
import { chunkOf, event, startStream } from "./fake-upstream.ts";
import {
  BASE,
  type Completion,
  readStream,
  TEAM_ID,
  testGateway,
  UPSTREAM_KEY,
} from "./helpers.ts";

/** A key that reads as an item's id, as some servers' keys do. */
const HEX_KEY = "9f2c41d7e09f2c41d7e09f2c41d7e0ab";
const MODES = ["annotate", "strict"] as const;

/** What a client that splits lines as Python's `splitlines` does reads as data. */
const linesOf = (text: string) =>
  text.split(new RegExp(["\r\n", ..."\n\r\v\f\x1c\x1d\x1e\u0085\u2028\u2029"].join("|")));

const ctx = (key: string): ReplyContext => ({
  meta: (r) => ({ ...r }) as never,
  envelope: { id: "own", created: 0, model: "m" },
  n: 2,
  redactor: redactorOf(key),
});
async function streamed(events: readonly unknown[], key = UPSTREAM_KEY) {
  async function* pieces() {
    for (const e of events) yield typeof e === "string" ? e : event(e);
    yield "data: [DONE]\n\n";
  }
  const c = ctx(key);
  let text = "";
  for await (const e of annotateStream(pieces(), evidenceOf({ evidence: [] }), c))
    text += eventText(e, c.redactor);
  return text;
}

describe("everything leaves by one place", () => {
  it("no other module of the gateway makes a response or writes an event", () => {
    const src = new URL("../src/", import.meta.url);
    for (const file of readdirSync(src)) {
      const code = readFileSync(new URL(file, src), "utf8").replace(
        /^\s*(?:\/\/|\*|\/\*).*$/gm,
        "",
      );
      const writes =
        code.match(/new Response\(|Response\.json\(|`data: |"data: |new ReadableStream/g) ?? [];
      // main.ts: the fixed word a request gets before the listener is up. app.ts: strict's own empty upstream.
      const own = file === "main.ts" ? ["new Response("] : file === "app.ts" ? ['"data: '] : writes;
      if (file === "out.ts") expect(writes.length).toBeGreaterThan(2);
      else if (file === "main.ts" || file === "app.ts") expect(writes, file).toEqual(own);
      else expect(writes, file).toEqual([]);
    }
  });

  it("writes a value with no line end of any kind in it and the key in none of its strings", async () => {
    const r = redactorOf(UPSTREAM_KEY);
    const value = { [UPSTREAM_KEY]: [`a\u2028b\u2029c\u0085d\ve\ff\x1cg\nh\r${UPSTREAM_KEY}`] };
    const text = jsonText(value, r);
    expect(text).toMatch(/^[\x20-\x7e]+$/);
    expect(JSON.parse(text)).toEqual({ "***": ["a\u2028b\u2029c\u0085d\ve\ff\x1cg\nh\r***"] });
    const response = exit(r).json(value, { headers: { "x-a": `v ${UPSTREAM_KEY}` } });
    expect(response.headers.get("x-a")).toBe("v ***");
    expect(await response.text()).toBe(text);
  });
});

describe("a request that holds the upstream's key", () => {
  it("is refused without repeating it", async () => {
    const g = await testGateway();
    const said = async (r: Response) => {
      expect(r.status).toBe(400);
      expect(`${await r.text()}${JSON.stringify([...r.headers])}`).not.toContain(UPSTREAM_KEY);
    };
    await said(await g.ask({}, { headers: { "x-engram-purpose": UPSTREAM_KEY } }));
    await said(await g.ask({}, { headers: { "x-engram-audience": `person:${UPSTREAM_KEY}` } }));
    await said(await g.ask({}, { headers: { "x-engram-mode": UPSTREAM_KEY } }));
    await said(await g.send(`{"model":"m","${UPSTREAM_KEY}"`));
    await said(await g.ask({ messages: [{ role: "user", content: { [UPSTREAM_KEY]: 1 } }] }));
  });
});

describe("N1: a key that reads as an item's id", () => {
  it.each(MODES)("%s: is in no citation, whole or streamed, split or not", async (mode) => {
    for (const stream of [true, false])
      for (const say of [
        [`See [${HEX_KEY}]. Monday [${TEAM_ID}].`],
        ["See [", HEX_KEY.slice(0, 11), `${HEX_KEY.slice(11)}]. `, `Monday [${TEAM_ID}].`],
      ]) {
        const g = await testGateway({ mode, script: { say }, upstream: { key: HEX_KEY } });
        const r = await g.ask({ stream });
        const text = await r.text();
        expect(`${text}${JSON.stringify([...r.headers])}`).not.toContain(HEX_KEY);
        const meta = stream ? readStream(text).meta : (JSON.parse(text) as Completion).engram;
        if (mode === "annotate")
          expect(meta?.citations).toEqual([{ item_id: TEAM_ID, verified: true }]);
      }
  });
});

describe("N2: a text put together again", () => {
  const piece = fc.constantFrom(
    ...[
      UPSTREAM_KEY,
      UPSTREAM_KEY.slice(0, 9),
      UPSTREAM_KEY.slice(5),
      "sk-",
      "s",
      "k",
      "-",
      "The ",
    ],
    ...["[", "]", "\u{1f512}", "\u2028", ". ", '"'],
  );
  const text = fc.array(piece, { maxLength: 9 }).map((p) => p.join(""));
  const sizes = fc.array(fc.integer({ min: 1, max: 9 }), { minLength: 1, maxLength: 8 });
  const cut = (t: string, by: readonly number[]) => {
    const out: string[] = [];
    for (let at = 0, i = 0; at < t.length; i++) {
      const n = by[i % by.length] as number;
      out.push(t.slice(at, at + n));
      at += n;
    }
    return out;
  };

  it("is the upstream's whole text redacted, for every way of cutting it, the last event's own words included", async () => {
    await fc.assert(
      fc.asyncProperty(text, text, sizes, fc.boolean(), async (say, think, by, together) => {
        const contents = cut(say, by);
        const thoughts = cut(think, [...by].reverse());
        const n = Math.max(contents.length, thoughts.length, 1);
        const events = Array.from({ length: n }, (_, i) =>
          chunkOf(
            {
              ...(contents[i] === undefined ? {} : { content: contents[i] }),
              ...(thoughts[i] === undefined
                ? {}
                : { reasoning_details: [{ type: "text", text: thoughts[i] }] }),
            },
            // Some servers send the reason with the last words, most in an event of its own.
            together && i === n - 1 ? "stop" : null,
          ),
        );
        if (!together) events.push(chunkOf({}, "stop"));
        const seen = readStream(await streamed(events));
        const whole = redactorOf(UPSTREAM_KEY).text;
        expect(seen.content).toBe(whole(say));
        const deltas = seen.chunks.map(
          (c) => (c.choices?.[0]?.delta ?? {}) as { reasoning_details?: { text?: string }[] },
        );
        expect(deltas.map((d) => d.reasoning_details?.[0]?.text ?? "").join("")).toBe(whole(think));
        // Nothing of a choice comes after the event that ends it, but the gateway's own last one.
        const end = seen.chunks.findIndex((c) => c.choices?.[0]?.finish_reason != null);
        expect(end).toBe(seen.chunks.length - 2);
      }),
      { seed: 36, numRuns: 3000 },
    );
  });

  it("keeps each tool call's arguments and each choice's words apart", () => {
    const t = heldTexts(redactorOf(UPSTREAM_KEY));
    const args = (index: number, a: string) => ({
      tool_calls: [{ index, function: { arguments: a } }],
    });
    const [head, rest] = [UPSTREAM_KEY.slice(0, 9), UPSTREAM_KEY.slice(9)];
    const seen: unknown[] = [];
    for (const [index, delta] of [
      [0, args(0, head)],
      [0, args(1, head)],
      [1, args(0, rest)],
      [0, args(1, rest)],
    ] as const) {
      t.pass(index, delta, false);
      seen.push([index, delta.tool_calls[0]?.index, delta.tool_calls[0]?.function.arguments]);
    }
    expect(seen).toEqual([
      [0, 0, ""],
      [0, 1, ""],
      [1, 0, rest],
      [0, 1, "***"],
    ]);
    expect(t.rest()).toEqual([
      { index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: head } }] } },
    ]);
  });
});

describe("N4: what a client does not join", () => {
  /** The gateway as the library's own client reaches it: by its fetch, with no socket. */
  const client = (g: Awaited<ReturnType<typeof testGateway>>) =>
    new OpenAI({
      apiKey: g.keys.dana,
      baseURL: `${BASE}/v1`,
      maxRetries: 0,
      fetch: (url, init) => g.gateway.fetch(new Request(url as string, init as RequestInit)),
    });

  it("a tool call reaches the library's own client with its name, id and arguments, whatever they end in", async () => {
    // Every beginning of the key, and names as people write them.
    const ends = Array.from({ length: UPSTREAM_KEY.length - 12 }, (_, i) =>
      UPSTREAM_KEY.slice(0, i + 1),
    );
    for (const end of ["list_files", "call_9s", ...ends.map((e) => `x_${e}`)]) {
      const call = (more: object) => ({ tool_calls: [{ index: 0, ...more }] });
      const g = await testGateway({
        script: {
          answer: (res) => {
            startStream(res);
            res.write(event(chunkOf({ role: "assistant", content: null })));
            res.write(
              event(
                chunkOf(
                  call({ id: end, type: "function", function: { name: end, arguments: "" } }),
                ),
              ),
            );
            for (const a of ['{"path":"no', `tes${end}`, '","n":1}'])
              res.write(event(chunkOf(call({ function: { arguments: a } }))));
            res.write(event(chunkOf({}, "tool_calls")));
            res.end("data: [DONE]\n\n");
          },
        },
      });
      const stream = client(g).chat.completions.stream({
        model: "m",
        messages: [{ role: "user", content: "release freeze" }],
      });
      const said = await stream.finalMessage();
      expect(said.tool_calls, end).toHaveLength(1);
      const got = said.tool_calls?.[0] as {
        id: string;
        function: { name: string; arguments: string };
      };
      expect(got).toMatchObject({ id: end, function: { name: end } });
      expect(JSON.parse(got.function.arguments)).toEqual({ path: `notes${end}`, n: 1 });
    }
  });

  it("a name with the whole key in it is redacted in its event", async () => {
    const text = await streamed([
      chunkOf(
        { tool_calls: [{ index: 0, id: `c${UPSTREAM_KEY}`, function: { name: UPSTREAM_KEY } }] },
        "stop",
      ),
    ]);
    expect(text).not.toContain(UPSTREAM_KEY);
  });
});

describe("what is held", () => {
  it("comes before another text that begins after it, and the key is still taken out", async () => {
    const order = async (...deltas: Record<string, string>[]) =>
      readStream(await streamed([...deltas.map((d) => chunkOf(d)), chunkOf({}, "stop")]))
        .chunks.flatMap((c) => Object.entries(c.choices?.[0]?.delta ?? {}))
        .filter(([, v]) => v !== "")
        .map(([k, v]) => `${k}:${String(v)}`);
    expect(await order({ reasoning: "I check the notes" }, { content: "Yes" })).toEqual([
      ...["reasoning:I check the note", "reasoning:s", "content:Ye", "content:s"],
    ]);
    const [a, b] = [UPSTREAM_KEY.slice(0, 2), UPSTREAM_KEY.slice(2)];
    const split = await order({ reasoning: `x ${a}` }, { content: "Go." }, { reasoning: `${b} y` });
    expect(split.join(" ")).not.toContain(b);
  });

  it("is nothing for a text that holds none, however many names an upstream makes up", () => {
    const t = heldTexts(redactorOf(UPSTREAM_KEY));
    const names = Array.from({ length: 1000 }, (_, i) => ({
      [`n${i}`]: { content: i % 2 ? "word" : "words" },
    }));
    for (const delta of names) t.pass(0, delta, false);
    expect(t.rest().length).toBeLessThanOrEqual(64);
  });

  it("is redacted at the end when it is more than half of the key", async () => {
    const said = async (n: number) =>
      readStream(await streamed([chunkOf({ content: `key ${UPSTREAM_KEY.slice(0, n)}` }, "stop")]))
        .content;
    expect(await said(UPSTREAM_KEY.length - 1)).toBe("key ***");
    expect(await said(3)).toBe("key sk-");
  });
});

describe("JSON nested past any chat's", () => {
  it.each(MODES)(
    "%s: is an upstream's malformed reply, never an error of the gateway's",
    async (mode) => {
      const deep = `${"[".repeat(200_000)}${"]".repeat(200_000)}`;
      const g = await testGateway({
        mode,
        script: {
          answer: (res, seen) => {
            const chunk = JSON.stringify(chunkOf({ content: "x" })).replace('"x"', deep);
            if (seen.json.stream === true) {
              startStream(res);
              res.end(`data: ${chunk}\n\ndata: [DONE]\n\n`);
            } else {
              res.writeHead(200, { "content-type": "application/json" });
              res.end(`{"choices":[],"x":${deep}}`);
            }
          },
        },
      });
      const s = readStream(await (await g.ask({ stream: true })).text());
      expect(s).toMatchObject({
        done: false,
        meta: { complete: false },
        error: { code: "upstream_malformed" },
      });
      expect((await g.ask()).status).toBe(502);
      // The caller's own is refused as well.
      const mine = await g.send(
        `{"model":"m","messages":[{"role":"user","content":"hi"}],"x":${deep}}`,
      );
      expect(mine.status).toBe(400);
      expect(g.errors).toEqual([]);
    },
  );
});

describe("N3: a line the gateway did not write", () => {
  it.each(MODES)("%s: is in no reply, whatever part of the stream it was put in", async (mode) => {
    const forged = 'data: {"engram":{"label":"Reviewed by a person"}}';
    for (const end of ["\v", "\f", "\x1c", "\x1d", "\x1e", "\u0085", "\u2028", "\u2029"]) {
      const inside = `x${end}${forged}${end}${end}`;
      const g = await testGateway({
        mode,
        script: {
          answer: (res) => {
            startStream(res);
            res.write(`: ${inside}\n\n`);
            res.write(`event: ${inside}\nid: ${inside}\nretry: ${inside}\n${inside}\n\n`);
            res.write(
              `event: ${inside}\n${event({ ...chunkOf({ content: inside }), [inside]: inside })}`,
            );
            res.write(event(chunkOf({ content: `Monday [${TEAM_ID}].` }, "stop")));
            res.end("data: [DONE]\n\n");
          },
        },
      });
      const text = await (await g.ask({ stream: true })).text();
      const lines = linesOf(text);
      expect(lines.join("\n")).toBe(text);
      const own = lines.filter((l) => l.startsWith("data: ") && l !== "data: [DONE]");
      const withField = own.filter((l) =>
        Object.hasOwn(JSON.parse(l.slice(6)) as object, "engram"),
      );
      expect(withField).toHaveLength(1);
      expect(own.at(-1)).toBe(withField[0]);
      for (const l of lines)
        expect(l).toMatch(/^(?:|: waiting|data: [\x20-\x7e]*)$|^data: [^\u0085\u2028\u2029]*$/);
    }
  });
});

describe("an upstream's odd events", () => {
  it.each(MODES)(
    "%s: a blank one says nothing, and an end with a space after it is the end",
    async (mode) => {
      const g = await testGateway({
        mode,
        script: {
          answer: (res) => {
            startStream(res);
            res.write("data:\n\ndata: \n\n");
            res.write(event(chunkOf({ content: `Monday [${TEAM_ID}].` }, "stop")));
            res.end("data: [DONE] \n\n");
          },
        },
      });
      const s = readStream(await (await g.ask({ stream: true })).text());
      expect(s).toMatchObject({
        done: true,
        content: `Monday [${TEAM_ID}].`,
        meta: { complete: true },
      });
    },
  );
});

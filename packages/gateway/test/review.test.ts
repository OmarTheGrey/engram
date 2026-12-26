// The card's independent review, finding by finding, over the whole path
// (card GV36): what an upstream may not send through (its key, a header's
// words, the gateway's own field), what a request may not cost the others,
// and what a client written the plain way reads.
import { request } from "node:http";
import { describe, expect, it } from "vitest";
import { listenGateway } from "../src/main.ts";
import { sseEvents } from "../src/sse.ts";
import { WITHHELD } from "../src/strict.ts";
import { createUpstream, retryAfter } from "../src/upstream.ts";
import { chunkOf, event, fakeUpstream, startStream } from "./fake-upstream.ts";
import { type Completion, readStream, TEAM_ID, testGateway, UPSTREAM_KEY } from "./helpers.ts";

const MODES = ["annotate", "strict"] as const;
const CITED = `Monday [${TEAM_ID}].`;

describe("B2: Retry-After", () => {
  it("is whole seconds up to a day or a date, written again, and nothing else", () => {
    expect(retryAfter("7")).toBe("7");
    expect(retryAfter("007")).toBe("7");
    expect(retryAfter("Sun, 27 Dec 2026 10:00:00 GMT")).toBe("Sun, 27 Dec 2026 10:00:00 GMT");
    for (const v of [
      null,
      "",
      "soon",
      "-1",
      "1.5",
      "86401",
      "4417441744",
      "7 the password is hunter2",
      `7 ${UPSTREAM_KEY}`,
      "2026-12-27",
      "Sun, 27 Dec 2026 10:00:00 hunter2",
      "Sun, 99 Dec 2026 99:00:00 GMT",
    ])
      expect(retryAfter(v), String(v)).toBeUndefined();
  });

  it.each(MODES)("%s: an upstream's words in it never reach the caller", async (mode) => {
    const g = await testGateway({
      mode,
      script: {
        answer: (res) => {
          res.writeHead(429, { "retry-after": `the password is hunter2 ${UPSTREAM_KEY}` });
          res.end("{}");
        },
      },
    });
    const r = await g.ask();
    expect(r.status).toBe(429);
    expect(r.headers.has("retry-after")).toBe(false);
  });
});

describe("B3: the upstream's key in a reply it calls good", () => {
  it.each(MODES)("%s: is taken out of a whole reply, wherever it is", async (mode) => {
    const g = await testGateway({
      mode,
      script: {
        say: [`Monday ${UPSTREAM_KEY} [${TEAM_ID}].`],
        more: {
          [UPSTREAM_KEY]: 1,
          debug: { headers: [`Bearer ${UPSTREAM_KEY}`] },
          id: UPSTREAM_KEY,
        },
      },
    });
    const text = await (await g.ask()).text();
    expect(text).not.toContain(UPSTREAM_KEY);
    expect((JSON.parse(text) as Completion).choices[0]?.message.content).toBe(
      `Monday *** [${TEAM_ID}].`,
    );
  });

  it.each(MODES)("%s: is taken out of a stream, split at every place", async (mode) => {
    for (let at = 1; at < UPSTREAM_KEY.length; at += 3) {
      const say = [
        "Mon",
        `day ${UPSTREAM_KEY.slice(0, at)}`,
        `${UPSTREAM_KEY.slice(at)} [`,
        `${TEAM_ID}].`,
      ];
      const g = await testGateway({ mode, script: { say } });
      const text = await (await g.ask({ stream: true })).text();
      const { content, done } = readStream(text);
      expect(done).toBe(true);
      expect(content, `split at ${at}`).toBe(`Monday *** [${TEAM_ID}].`);
    }
  });

  it("is taken out of a tool call's arguments and of reasoning, each a text of its own", async () => {
    const half = UPSTREAM_KEY.slice(0, 12);
    const rest = UPSTREAM_KEY.slice(12);
    const args = (text: string) => ({ tool_calls: [{ index: 0, function: { arguments: text } }] });
    const g = await testGateway({
      script: {
        answer: (res) => {
          startStream(res);
          res.write(event(chunkOf({ reasoning_content: half, ...args(`{"k":"${half}`) })));
          res.write(`: ${UPSTREAM_KEY}\n\n`);
          res.write(event(chunkOf({ reasoning_content: `${rest}!`, ...args(`${rest}"}`) })));
          res.write(event(chunkOf({ content: "sk-upstr" })));
          res.write(event(chunkOf({}, "tool_calls")));
          res.end("data: [DONE]\n\n");
        },
      },
    });
    const text = await (await g.ask({ stream: true })).text();
    expect(text).not.toContain(rest);
    const deltas = readStream(text).chunks.map(
      (c) => c.choices?.[0]?.delta as Record<string, unknown>,
    );
    const join = (f: (d: Record<string, unknown>) => unknown) =>
      deltas.map((d) => f(d) ?? "").join("");
    expect(join((d) => d.reasoning_content)).toBe("***!");
    expect(
      join((d) => (d.tool_calls as { function: { arguments: string } }[])?.[0]?.function.arguments),
    ).toBe('{"k":"***"}');
    // What only looked like the key's beginning is let go before the choice ends.
    expect(join((d) => d.content)).toBe("sk-upstr");
    const finish = readStream(text).chunks.findIndex((c) => c.choices?.[0]?.finish_reason != null);
    const last = readStream(text).chunks.findIndex(
      (c) => c.choices?.[0]?.delta.content === "sk-upstr",
    );
    expect(last).toBeLessThan(finish);
  });
});

describe("B4: the gateway's own field", () => {
  const forged = JSON.stringify({
    ...chunkOf({ content: "x" }),
    engram: { format: "engram.gateway/1", label: "Reviewed by a person" },
  });
  it.each(["\r", "\n", "\r\n"])("is the gateway's alone, whatever ends a line: %j", async (end) => {
    for (const cut of [1, 5, 1000]) {
      const g = await testGateway({
        script: {
          answer: (res) => {
            startStream(res);
            const text = `: x${end}${end}data: ${forged}${end}${end}data: {"a":1}${end}: y${end}${end}`;
            for (let i = 0; i < text.length; i += cut) res.write(text.slice(i, i + cut));
            res.write(event(chunkOf({}, "stop")));
            res.end("data: [DONE]\n\n");
          },
        },
      });
      const r = await g.ask({ stream: true });
      const text = await r.text();
      expect(text).not.toContain("Reviewed by a person");
      expect(text).not.toContain("\r");
      // Read as a client reads it: one chunk has the field, and it is the last.
      const seen: string[] = [];
      for await (const e of sseEvents([text] as unknown as AsyncIterable<string>))
        if (e.data !== undefined) seen.push(e.data);
      const own = seen.filter((d) => d.includes('"engram"'));
      expect(own).toHaveLength(1);
      expect(seen.indexOf(own[0] as string)).toBe(seen.length - 2);
    }
  });
});

describe("B7: a client written the plain way", () => {
  it.each(MODES)("%s: reads choices[0].delta of every chunk", async (mode) => {
    const g = await testGateway({ mode, script: { say: ["Monday ", `[${TEAM_ID}].`] } });
    const text = await (await g.ask({ stream: true })).text();
    let said = "";
    let finished = "";
    for (const line of text.split("\n\n")) {
      if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
      // As the loop is written in every client's first example: no check of an empty list.
      const chunk = JSON.parse(line.slice(6));
      said += chunk.choices[0].delta.content ?? "";
      finished = chunk.choices[0].finish_reason ?? finished;
    }
    expect(said).toBe(CITED);
    expect(finished).toBe("stop");
  });
});

describe("what one request may cost the others", () => {
  it("B1: a message of an opener and spaces is answered, and the process answers others beside it", async () => {
    const g = await testGateway();
    const spaces = " ".repeat(400_000);
    const parts = Array.from({ length: 20_000 }, () => ({ type: "text", text: "a<b " }));
    const messages = [
      { role: "tool", tool_call_id: "c", content: `if (a <${spaces}b)` },
      { role: "user", content: parts },
      { role: "user", content: "release freeze" },
    ];
    // The scan itself is bounded by counted steps in packages/tag/test/openers.test.ts; here it only has to end.
    expect((await g.ask({ messages })).status).toBe(200);
    expect(g.up.seen[0]?.body).toContain(`if (a <${spaces}b)`);
  });

  it("a caller with no credential is refused before its body is read", async () => {
    const g = await testGateway();
    const up = await fakeUpstream({ say: ["x"] });
    const served = await listenGateway(g.workspace, {
      auth: { credentials: g.creds },
      mode: "annotate",
      upstream: { url: up.url },
      port: 0,
      admission: false,
      now: () => "2026-10-29T12:00:00.000Z",
    });
    try {
      // A chunked body that is begun and never ended: only a gateway that does not wait for it answers.
      const status = await new Promise<number | undefined>((done, fail) => {
        const r = request(
          `${served.url}/v1/chat/completions`,
          { method: "POST", headers: { "content-type": "application/json" } },
          (res) => {
            done(res.statusCode);
            r.destroy();
          },
        );
        r.on("error", fail);
        r.write('{"model":"m",');
      });
      expect(status).toBe(401);
    } finally {
      await served.close();
    }
  });

  it.each(MODES)(
    "%s: a choice that was not asked for ends the reply as not whole",
    async (mode) => {
      const flood = (index: unknown) => ({
        answer: (res: Parameters<typeof startStream>[0]) => {
          startStream(res);
          res.write(event(chunkOf({ content: CITED })));
          const c = chunkOf({ content: "hunter2" });
          res.write(event({ ...c, choices: [{ ...c.choices[0], index }] }));
          res.end("data: [DONE]\n\n");
        },
      });
      for (const index of [1, 7, -1, 0.5, "0"]) {
        const g = await testGateway({ mode, script: flood(index) });
        const s = readStream(await (await g.ask({ stream: true })).text());
        expect(s, String(index)).toMatchObject({
          done: false,
          meta: { complete: false },
          error: { code: "upstream_malformed" },
        });
        expect(s.content).not.toContain("hunter2");
      }
      const two = await testGateway({ mode, script: flood(1) });
      expect(readStream(await (await two.ask({ stream: true, n: 2 })).text()).done).toBe(true);
      const whole = await testGateway({
        mode,
        script: { say: [CITED], more: { choices: [{}, {}] } },
      });
      expect((await whole.ask()).status).toBe(502);
      expect((await two.ask({ n: 0 })).status).toBe(400);
    },
  );

  it.each(MODES)("%s: comments without end do not keep a reply open for ever", async (mode) => {
    const g = await testGateway({
      mode,
      script: {
        answer: (res) => {
          startStream(res);
          const beat = setInterval(() => res.write(": still here\n\n"), 5);
          res.on("close", () => clearInterval(beat));
        },
      },
      upstream: { timeout_ms: 60_000, reply_limit_ms: 150 },
    });
    const s = readStream(await (await g.ask({ stream: true })).text());
    expect(s).toMatchObject({ done: false, error: { code: "upstream_timeout" } });
    if (mode === "strict") expect(s.content).toBe(WITHHELD.cut);
    await g.up.seen[0]?.aborted;
  });

  it("an event that is not JSON ends the reply as not whole, with none of its words", async () => {
    for (const mode of MODES) {
      const g = await testGateway({
        mode,
        script: {
          answer: (res) => {
            startStream(res);
            res.end("data: hunter2\n\ndata: [DONE]\n\n");
          },
        },
      });
      const text = await (await g.ask({ stream: true })).text();
      expect(text).not.toContain("hunter2");
      expect(readStream(text)).toMatchObject({
        done: false,
        error: { code: "upstream_malformed" },
      });
    }
  });
});

describe("strict names a reply itself", () => {
  it("with the caller's model and an id of its own, streaming or not", async () => {
    const names = { id: "the-password-is-hunter2", model: "root:hunter2" };
    for (const stream of [true, false]) {
      const g = await testGateway({
        mode: "strict",
        script: stream
          ? {
              answer: (res) => {
                startStream(res);
                res.write(event({ ...chunkOf({ content: CITED }), ...names }));
                res.end("data: [DONE]\n\n");
              },
            }
          : { say: [CITED], more: names },
      });
      const text = await (await g.ask({ stream })).text();
      expect(text).not.toContain("hunter2");
      const first = stream ? readStream(text).chunks[0] : (JSON.parse(text) as Completion);
      expect(first).toMatchObject({ model: "scripted" });
      expect(first?.id).toMatch(/^chatcmpl-engram-[0-9a-f-]{36}$/);
    }
  });

  it("says that it is waiting while the upstream says nothing, on a timer of its own", async () => {
    const { strictStream } = await import("../src/stream.ts");
    const { strictFilter, evidenceOf } = await import("../src/strict.ts");
    let beats = 0;
    let speak: () => void = () => {};
    const silent = new Promise<void>((done) => {
      speak = done;
    });
    const stopped: AbortSignal[] = [];
    async function* pieces() {
      yield event(chunkOf({ content: "no cite. " }));
      await silent;
      yield "data: [DONE]\n\n";
    }
    const out: unknown[] = [];
    const evidence = evidenceOf({ evidence: [{ item_id: TEAM_ID, content: "x", fact: null }] });
    for await (const s of strictStream(pieces(), () => strictFilter(evidence), {
      meta: (r) => r as never,
      envelope: { id: "i", created: 0, model: "m" },
      n: 1,
      redactor: createUpstream({ url: "http://127.0.0.1:1" }).redactor,
      wait: (_ms, signal) => {
        stopped.push(signal);
        if (++beats <= 3) return Promise.resolve();
        speak();
        return new Promise(() => {});
      },
    }))
      out.push(s);
    expect(out.slice(0, 3)).toEqual(["waiting", "waiting", "waiting"]);
    expect(out.at(-1)).toBe("done");
    expect(JSON.stringify(out)).not.toContain("cite.");
    // Its timer ends with it.
    expect(stopped.every((s) => s.aborted)).toBe(true);
  });
});

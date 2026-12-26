// A scripted OpenAI-compatible upstream for the gateway's tests (card GV36):
// a loopback HTTP server in this process that keeps every request it gets, as
// bytes, and answers from a script. No model, and no network beyond loopback.
import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach } from "vitest";

/** One request the upstream got. */
export interface Seen {
  path: string;
  headers: IncomingHttpHeaders;
  body: string;
  json: { messages: { role: string; content: unknown }[] } & Record<string, unknown>;
  /** Resolves when the caller's connection closed before the reply was finished. */
  aborted: Promise<void>;
}

/** What it answers with; one script for every request. */
export type Script =
  /** The reply's text, streamed in these pieces when the request asks for a stream. */
  | { say: string[]; more?: Record<string, unknown> }
  /** Anything else. */
  | { answer: (res: ServerResponse, seen: Seen) => void };

export const chunkOf = (delta: Record<string, unknown>, finish: string | null = null) => ({
  id: "chatcmpl-up1",
  object: "chat.completion.chunk",
  created: 1700000000,
  model: "scripted-1",
  choices: [{ index: 0, delta, finish_reason: finish }],
});
export const event = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;

export function startStream(res: ServerResponse) {
  res.writeHead(200, { "content-type": "text/event-stream" });
}

const open: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of open.splice(0)) await close();
});

export async function fakeUpstream(script: Script) {
  const seen: Seen[] = [];
  /** The headers of each request that is no POST, such as doctor's. */
  const probes: IncomingHttpHeaders[] = [];
  const server = createServer((req, res) => {
    if (req.method !== "POST") {
      probes.push(req.headers);
      res.writeHead(405);
      res.end();
      return;
    }
    const pieces: Buffer[] = [];
    req.on("data", (d: Buffer) => pieces.push(d));
    req.on("end", () => {
      const body = Buffer.concat(pieces).toString("utf8");
      const one: Seen = {
        path: req.url ?? "",
        headers: req.headers,
        body,
        json: JSON.parse(body),
        aborted: new Promise((done) =>
          res.on("close", () => {
            if (!res.writableFinished) done();
          }),
        ),
      };
      seen.push(one);
      if ("answer" in script) return script.answer(res, one);
      if (one.json.stream === true) {
        startStream(res);
        res.write(event(chunkOf({ role: "assistant", content: "" })));
        for (const content of script.say) res.write(event(chunkOf({ content })));
        res.write(event(chunkOf({}, "stop")));
        res.end("data: [DONE]\n\n");
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          id: "chatcmpl-up1",
          object: "chat.completion",
          created: 1700000000,
          model: "scripted-1",
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: script.say.join("") },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 7, completion_tokens: 5, total_tokens: 12 },
          ...script.more,
        }),
      );
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
  };
  open.push(close);
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, probes, close };
}

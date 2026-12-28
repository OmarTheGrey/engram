// A scripted model for the gateway to stand in front of (card GV59a), on
// loopback: no model, and nothing beyond this machine. It answers a chat
// completion with one sentence that cites the first memory it was given, the
// form strict mode passes, streamed in pieces or whole, and takes any other
// post (an OpenTelemetry batch) with an empty answer. It says nothing of how
// long a real model takes: card GV59b times the gateway against it asked
// directly.
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface Upstream {
  /** Its base URL, ending in /v1: what `--upstream` is given. */
  url: string;
  /** How many posts it has answered. */
  asked(): number;
  close(): Promise<void>;
}

const chunk = (delta: Record<string, unknown>, finish: string | null = null) => ({
  id: "chatcmpl-scripted",
  object: "chat.completion.chunk",
  created: 1_700_000_000,
  model: "scripted",
  choices: [{ index: 0, delta, finish_reason: finish }],
});

function answer(body: string, res: ServerResponse): void {
  const asked = JSON.parse(body) as { stream?: boolean; messages: { content: unknown }[] };
  const cited = /item_id=\\?"([0-9a-f-]{36})/.exec(JSON.stringify(asked.messages))?.[1];
  const said = `The release freeze starts on Friday${cited === undefined ? "" : ` [${cited}]`}.`;
  if (asked.stream !== true) {
    const message = { role: "assistant", content: said };
    const whole = { ...chunk({}), object: "chat.completion" };
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ...whole, choices: [{ index: 0, message, finish_reason: "stop" }] }));
    return;
  }
  res.writeHead(200, { "content-type": "text/event-stream" });
  const send = (value: unknown) => res.write(`data: ${JSON.stringify(value)}\n\n`);
  send(chunk({ role: "assistant", content: "" }));
  for (const piece of said.split(/(?<= )/)) send(chunk({ content: piece }));
  send(chunk({}, "stop"));
  res.end("data: [DONE]\n\n");
}

/** Starts the scripted model on a free port of the loopback. */
export async function startUpstream(): Promise<Upstream> {
  let asked = 0;
  const server = createServer((req, res) => {
    const pieces: Buffer[] = [];
    req.on("data", (d: Buffer) => pieces.push(d));
    req.on("end", () => {
      asked++;
      if (req.method === "POST" && req.url?.endsWith("/chat/completions"))
        answer(Buffer.concat(pieces).toString("utf8"), res);
      else res.writeHead(200, { "content-type": "application/json" }).end("{}");
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/v1`,
    asked: () => asked,
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}

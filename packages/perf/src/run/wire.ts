// The two ways a warm entry is asked (card GV59b): an HTTP request on a kept
// connection, and a JSON-RPC message to an MCP server over its pipe or over
// streamable HTTP. Each is timed from its sending to its last byte, on the
// wire: reading the answer into data is the asker's own time and is not in it.
import type { ChildProcess } from "node:child_process";
import { Agent, request as httpRequest } from "node:http";
import type { Json } from "../entry.ts";

/** One answer: its time, its first byte's, its size and its text. */
export interface Answered {
  ms: number;
  first_ms: number;
  bytes: number;
  status: number;
  text: string;
  headers: Readonly<Record<string, string | string[] | undefined>>;
}

const agent = new Agent({ keepAlive: true, maxSockets: 64, timeout: 4000 });

export function http(
  origin: string,
  ask: { method: string; path: string; headers?: Record<string, string>; body?: string },
): Promise<Answered> {
  return new Promise((done, fail) => {
    const url = new URL(ask.path, origin);
    const { body } = ask;
    const from = performance.now();
    const req = httpRequest(
      url,
      {
        ...{ method: ask.method, agent },
        headers: {
          "content-type": "application/json",
          ...(body === undefined ? {} : { "content-length": String(Buffer.byteLength(body)) }),
          ...ask.headers,
        },
      },
      (res) => {
        const pieces: Buffer[] = [];
        let first: number | undefined;
        res.on("data", (d: Buffer) => {
          first ??= performance.now() - from;
          pieces.push(d);
        });
        res.on("end", () => {
          const ms = performance.now() - from;
          const whole = Buffer.concat(pieces);
          done({
            ...{ ms, first_ms: first ?? ms, bytes: whole.length, status: res.statusCode ?? 0 },
            ...{ text: whole.toString("utf8"), headers: res.headers },
          });
        });
        res.on("error", fail);
      },
    );
    req.setTimeout(600_000, () => req.destroy(new Error("no answer after 600 s")));
    req.on("error", fail);
    req.end(body);
  });
}

/** An MCP session: `ask` sends one request and waits for its answer. */
export interface Session {
  ask(method: string, params?: Json): Promise<{ ms: number; bytes: number; result: Json }>;
}
const HELLO = {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "engram-perf", version: "0" },
};
type Message = { id?: number; result?: Json; error?: { message: string } };
const resultOf = (m: Message): Json => {
  if (m.error !== undefined) throw new Error(m.error.message);
  return m.result ?? null;
};

/** A session over a process's pipe; `messages` gives requests' texts for one that sends several at once. */
export function overPipe(
  child: ChildProcess,
): Session & { send(method: string, params?: Json): Promise<unknown> } {
  const waiting = new Map<number, (line: string, at: number) => void>();
  let failed: ((e: Error) => void) | undefined;
  const dead = new Promise<never>((_d, fail) => {
    failed = fail;
  });
  dead.catch(() => undefined);
  let err = "";
  child.stderr?.on("data", (d: Buffer) => {
    err += d.toString("utf8");
  });
  child.once("exit", (code) =>
    failed?.(new Error(`the session ended with ${code}: ${err.slice(-800)}`)),
  );
  let held = "";
  child.stdout?.setEncoding("utf8").on("data", (d: string) => {
    const at = performance.now();
    held += d;
    let end = held.indexOf("\n");
    while (end >= 0) {
      const line = held.slice(0, end);
      held = held.slice(end + 1);
      end = held.indexOf("\n");
      // The id alone is looked for: an answer may be long, and reading it is not the server's time.
      const id = Number(/"id":(\d+)/.exec(line.slice(-40))?.[1] ?? /"id":(\d+)/.exec(line)?.[1]);
      waiting.get(id)?.(line, at);
      waiting.delete(id);
    }
  });
  let n = 0;
  const send = (method: string, params?: Json) => {
    const id = ++n;
    const answer = new Promise<{ line: string; at: number }>((done) =>
      waiting.set(id, (line, at) => done({ line, at })),
    );
    const text = JSON.stringify({
      jsonrpc: "2.0",
      id,
      method,
      ...(params === undefined ? {} : { params }),
    });
    const from = performance.now();
    child.stdin?.write(`${text}\n`);
    return Promise.race([answer.then((a) => ({ ...a, ms: a.at - from })), dead]);
  };
  return {
    send,
    async ask(method, params) {
      const { line, ms } = await send(method, params);
      return { ms, bytes: Buffer.byteLength(line), result: resultOf(JSON.parse(line) as Message) };
    },
  };
}

/** Says hello, as every client does before it asks anything. */
export async function greet(child: ChildProcess): Promise<ReturnType<typeof overPipe>> {
  const session = overPipe(child);
  await session.ask("initialize", HELLO);
  child.stdin?.write(
    `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
  );
  return session;
}
export { HELLO };

/** A session over streamable HTTP. */
export async function overHttp(url: string): Promise<Session> {
  const { origin, pathname } = new URL(url);
  let n = 0;
  let headers: Record<string, string> = { accept: "application/json, text/event-stream" };
  const post = (message: Record<string, unknown>, more = headers) =>
    http(origin, { method: "POST", path: pathname, headers: more, body: JSON.stringify(message) });
  const messageOf = (a: Answered, id: number): Message => {
    const lines = /event-stream/.test(String(a.headers["content-type"]))
      ? a.text.split("\n").flatMap((l) => (l.startsWith("data: ") ? [l.slice(6)] : []))
      : [a.text];
    const found = lines
      .filter((l) => l.trim() !== "")
      .map((l) => JSON.parse(l) as Message)
      .find((m) => m.id === id);
    if (found === undefined) throw new Error(`no answer: ${a.status} ${a.text.slice(0, 300)}`);
    return found;
  };
  const hello = await post({ jsonrpc: "2.0", id: 0, method: "initialize", params: HELLO });
  resultOf(messageOf(hello, 0));
  headers = {
    ...headers,
    "mcp-session-id": String(hello.headers["mcp-session-id"] ?? ""),
    "mcp-protocol-version": HELLO.protocolVersion,
  };
  await post({ jsonrpc: "2.0", method: "notifications/initialized" });
  return {
    async ask(method, params) {
      const id = ++n;
      const a = await post(
        { jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) },
        // Another hello is another session's, which has no id yet.
        method === "initialize" ? { accept: headers.accept as string } : headers,
      );
      return { ms: a.ms, bytes: a.bytes, result: resultOf(messageOf(a, id)) };
    },
  };
}

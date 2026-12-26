// A TCP proxy between a Postgres handle and the embedded server, on a thread of
// its own (card GV21's review), so it runs while the test's main thread blocks
// on a statement. It counts on the wire what a deployment pays for, and it
// breaks the connection the ways a network does. Every count and mode is a
// slot of a shared array, so a test reads and sets it at once, between calls
// or inside one.
//
// - Turns: how many times the client sent something after hearing from the
//   server with nothing it sent before left to answer (no Sync or simple query
//   without its ReadyForQuery), over every connection. That is the number of
//   exchanges the network's own time is paid for: a statement whose answer the
//   client waits for before it sends the next costs a turn each, and so does a
//   Parse it waits to have described. What the client sends in one go is one
//   turn, however many chunks the operating system makes of it and however
//   early the server begins to answer; `delay` holds every chunk that long in
//   each direction, so a server on loopback is as far as one on a network, and
//   no answer comes back while a loaded machine is still sending. A test
//   prepares its log with no delay and sets one before it counts.
// - Silent: the connections open now carry nothing more, in either direction,
//   and are never closed, and a connection made meanwhile is accepted and
//   never answered (a firewall, a dropped load balancer entry, a failed host).
//   After `heal` a new connection works; the silenced ones stay silent.
// - Down: every connection is reset and every new one is reset (the server
//   restarting); `downFor` ends it after a time by itself, so an outage can end
//   while the test's thread waits in a call.
// - Cut at a commit: the connection that carries a transaction naming `text`
//   is reset at its COMMIT, `applied` once the server has answered it (the
//   client never hears) or before the server sees it; `after` says whether the
//   server is up or down afterwards.
import { connect, createServer, type Socket } from "node:net";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

/** The shared slots. */
const TURNS = 0;
const MODE = 1;
const CUTS = 2;
const CONNECTIONS = 3;
const DELAY = 4;
const UP = 0;
const SILENT = 1;
const DOWN = 2;

export interface CommitCut {
  /** A text the transaction to cut sends before its COMMIT (an item's words, its parameters included). */
  text: string;
  /** Whether the server applies the COMMIT before the client's connection is reset. */
  applied: boolean;
  /** What a new connection meets afterwards. */
  after: "up" | "down";
}

export interface PgProxy {
  /** The server's url through the proxy. */
  url: string;
  /** The exchanges so far (see the module comment). */
  turns(): number;
  /** Holds every chunk for `ms` from now on, in each direction. */
  delay(ms: number): void;
  /** The connections opened so far. */
  connections(): number;
  /** The commits cut so far. */
  cuts(): number;
  silence(): void;
  down(): void;
  /** Down for `ms` from now, every connection open now reset at once, then healed. */
  downFor(ms: number): Promise<void>;
  /** New connections work again; the connections silenced or reset stay lost. */
  heal(): void;
  /** Cuts the next transaction naming `cut.text` at its COMMIT, once. */
  cutAtCommit(cut: CommitCut): Promise<void>;
  close(): Promise<void>;
}

/** Starts the proxy in front of the server at `url`. */
export async function pgProxy(url: string): Promise<PgProxy> {
  const target = new URL(url);
  const shared = new Int32Array(new SharedArrayBuffer(20));
  const worker = new Worker(new URL(import.meta.url), {
    workerData: {
      pgProxy: true,
      shared,
      host: target.hostname,
      port: Number(target.port),
    },
  });
  const next = () => new Promise<{ port?: number }>((done) => worker.once("message", done));
  const { port } = await next();
  const through = new URL(url);
  through.hostname = "127.0.0.1";
  through.port = String(port);
  return {
    url: through.toString(),
    turns: () => Atomics.load(shared, TURNS),
    delay: (ms) => void Atomics.store(shared, DELAY, ms),
    connections: () => Atomics.load(shared, CONNECTIONS),
    cuts: () => Atomics.load(shared, CUTS),
    silence: () => void Atomics.store(shared, MODE, SILENT),
    down: () => void Atomics.store(shared, MODE, DOWN),
    heal: () => void Atomics.store(shared, MODE, UP),
    async downFor(ms) {
      const down = next();
      worker.postMessage({ downFor: ms });
      await down;
    },
    async cutAtCommit(cut) {
      const armed = next();
      worker.postMessage(cut);
      await armed;
    },
    async close() {
      await worker.terminate();
    },
  };
}

/** A simple query message whose text is COMMIT, as the driver sends it. */
const COMMIT_SENT = "COMMIT\u0000";
/** The server's CommandComplete of it: its tag, its length, its text. */
const COMMIT_DONE = "C\u0000\u0000\u0000\u000bCOMMIT\u0000";

/**
 * Reads the types of a stream's messages (a type byte, a length, a body) as its
 * chunks come; `startup`, whether the first has no type byte.
 */
function messages(startup: boolean, seen: (type: string) => void): (chunk: Buffer) => void {
  let head = Buffer.alloc(0);
  let skip = 0;
  let first = startup;
  return (chunk) => {
    let at = 0;
    while (at < chunk.length) {
      if (skip > 0) {
        const n = Math.min(skip, chunk.length - at);
        skip -= n;
        at += n;
        continue;
      }
      const need = (first ? 4 : 5) - head.length;
      const part = chunk.subarray(at, at + need);
      head = Buffer.concat([head, part]);
      at += part.length;
      if (part.length < need) return;
      skip = head.readUInt32BE(first ? 0 : 1) - 4;
      if (!first) seen(String.fromCharCode(head[0] as number));
      first = false;
      head = Buffer.alloc(0);
    }
  };
}

function serve(): void {
  const { shared, host, port } = workerData as {
    shared: Int32Array;
    host: string;
    port: number;
  };
  let cut: CommitCut | undefined;
  const mode = () => Atomics.load(shared, MODE);
  const open = new Set<Socket>();
  const later = (fn: () => void) => {
    const ms = Atomics.load(shared, DELAY);
    if (ms > 0) setTimeout(fn, ms);
    else fn();
  };
  const server = createServer((client: Socket) => {
    client.on("error", () => {});
    if (mode() === DOWN) {
      client.resetAndDestroy();
      return;
    }
    Atomics.add(shared, CONNECTIONS, 1);
    open.add(client);
    const upstream = connect(port, host);
    upstream.on("error", () => client.destroy());
    client.setNoDelay(true);
    upstream.setNoDelay(true);
    let silenced = false;
    let heard = true;
    // The Syncs and simple queries the server has yet to answer.
    let waiting = 0;
    const sent = messages(true, (type) => {
      if (type === "S" || type === "Q") waiting++;
    });
    const got = messages(false, (type) => {
      if (type === "Z") waiting = Math.max(0, waiting - 1);
    });
    let said = "";
    let cutting: CommitCut | undefined;
    const quiet = () => {
      if (mode() === SILENT) silenced = true;
      return silenced;
    };
    const reset = () => {
      Atomics.add(shared, CUTS, 1);
      if (cutting?.after === "down") Atomics.store(shared, MODE, DOWN);
      cutting = undefined;
      client.resetAndDestroy();
      upstream.destroy();
    };
    client.on("data", (chunk) => {
      if (quiet()) return;
      if (mode() === DOWN) {
        client.resetAndDestroy();
        upstream.destroy();
        return;
      }
      if (heard && waiting === 0) Atomics.add(shared, TURNS, 1);
      heard = false;
      sent(chunk);
      if (cut !== undefined) {
        said = `${said}${chunk.toString("latin1")}`.slice(-4_000_000);
        const at = said.indexOf(cut.text);
        if (at >= 0 && said.indexOf(COMMIT_SENT, at) >= 0) {
          cutting = cut;
          cut = undefined;
          said = "";
          if (!cutting.applied) {
            reset();
            return;
          }
        }
      }
      later(() => upstream.write(chunk));
    });
    let answered = "";
    upstream.on("data", (chunk) => {
      if (quiet()) return;
      if (cutting !== undefined) {
        // Nothing of the answer reaches the client: the server applied it.
        answered += chunk.toString("latin1");
        if (answered.includes(COMMIT_DONE)) reset();
        return;
      }
      later(() => {
        if (quiet() || client.destroyed) return;
        client.write(chunk);
        got(chunk);
        heard = true;
      });
    });
    client.on("close", () => {
      open.delete(client);
      upstream.destroy();
    });
    upstream.on("close", () => {
      if (!quiet() && cutting === undefined) later(() => client.destroy());
    });
  });
  parentPort?.on("message", (m: CommitCut | { downFor: number }) => {
    if ("downFor" in m) {
      Atomics.store(shared, MODE, DOWN);
      for (const s of open) s.resetAndDestroy();
      setTimeout(() => Atomics.store(shared, MODE, UP), m.downFor);
    } else cut = m;
    parentPort?.postMessage({});
  });
  server.listen(0, "127.0.0.1", () => {
    const at = server.address();
    parentPort?.postMessage({ port: typeof at === "object" && at ? at.port : 0 });
  });
}

if (!isMainThread && (workerData as { pgProxy?: boolean } | null)?.pgProxy === true) serve();

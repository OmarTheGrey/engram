// The gateway's process (card GV36): `engram gateway` runs this. It opens the
// workspace through the server's opener, with the flags `engram serve` takes,
// checks its credentials with the server's code, and listens, on loopback
// unless a TLS proxy stands in front (ADR 0042 decision 7), until it is
// stopped. It is a process of its own, and a log has one writer: it takes the
// log's writer lease when it opens the log (card GV21), so it is refused on a
// log `engram serve` serves, and a server on its own is refused.
import type { AddressInfo } from "node:net";
import type { Actor } from "@engram/core";
import {
  type Admission,
  appAuth,
  baseUrl,
  bindRefusal,
  type DecisionExport,
  isLoopbackAddress,
  isLoopbackHost,
  notLoopbackBound,
  type ServeAuth,
  UsageError,
  type Workspace,
} from "@engram/server";
import { createGateway } from "./app.ts";
import type { Mode } from "./route.ts";
import {
  createUpstream,
  isLoopbackUrl,
  keyRefusal,
  type UpstreamOptions,
  upstreamUrl,
} from "./upstream.ts";

/** The port `engram gateway` listens on unless --port names another. */
export const GATEWAY_PORT = 7315;

export interface GatewayListenOptions {
  auth: ServeAuth;
  mode: Mode;
  upstream: UpstreamOptions;
  /** Who asks under --insecure-loopback; required there, refused with credentials. */
  asker?: Actor;
  host?: string;
  port?: number;
  deadline_ms?: number;
  k?: number;
  now: () => string;
  decisions?: DecisionExport;
  /** Card GV22: admission control of the guards, or `false` for none; stated by every caller. */
  admission: Admission | false;
  onError?: (error: unknown) => void;
  /** ENGRAM_OFFLINE: with `1`, an upstream beyond loopback is refused. */
  offline?: boolean;
}

export interface GatewayListening {
  /** Such as http://127.0.0.1:7315; an OpenAI client's base URL is this with `/v1`. */
  url: string;
  port: number;
  /** The resource URL a token must be for; undefined under the waiver. */
  resource: string | undefined;
  /** The upstream's chat-completions URL. */
  upstream: string;
  close(): Promise<void>;
}

/** Why the gateway may not start as asked, or undefined; nothing is opened or bound to find out. */
export function gatewayRefusal(
  options: Pick<GatewayListenOptions, "auth" | "host" | "asker" | "upstream" | "offline">,
): string | undefined {
  const waived = options.auth.insecureLoopback === true;
  const bind = bindRefusal({
    host: options.host ?? "127.0.0.1",
    insecureLoopback: waived,
    credentials: !waived,
    resource: options.auth.insecureLoopback === true ? undefined : options.auth.resource,
  });
  if (bind !== undefined) return bind;
  if (waived && options.asker === undefined)
    return "--insecure-loopback has no credential to say who asks: name the one asker with --as (and --member)";
  if (!waived && options.asker !== undefined)
    return "--as names the asker under --insecure-loopback only; with credentials each request asks as its credential's actor";
  let url: URL;
  try {
    url = upstreamUrl(options.upstream.url);
  } catch (e) {
    return (e as Error).message;
  }
  if (options.offline === true && !isLoopbackUrl(url))
    return `ENGRAM_OFFLINE=1 refuses the upstream ${url.origin}: only one on loopback may be called`;
  return keyRefusal(options.upstream.key);
}

/** Listens over `workspace`, whose log is open; UsageError, before anything is bound, for gatewayRefusal. */
export function listenGateway(
  workspace: Workspace,
  options: GatewayListenOptions,
): Promise<GatewayListening> {
  const refusal = gatewayRefusal(options);
  if (refusal !== undefined) throw new UsageError(refusal);
  const host = options.host ?? "127.0.0.1";
  const upstream = createUpstream(options.upstream);
  return import("@hono/node-server").then(
    ({ serve }) =>
      new Promise((done, reject) => {
        let gateway: ReturnType<typeof createGateway> | undefined;
        const server = serve(
          {
            // The Node request rides along as env, as listen.ts passes it.
            fetch: (request: Request, env: unknown) =>
              gateway === undefined
                ? new Response("starting", { status: 503 })
                : gateway.fetch(request, env),
            hostname: host,
            port: options.port ?? GATEWAY_PORT,
          },
          (info: AddressInfo) => {
            if (isLoopbackHost(host) && !isLoopbackAddress(info.address)) {
              server.close();
              reject(notLoopbackBound(info.address));
              return;
            }
            const url = baseUrl(isLoopbackHost(host) ? host : "127.0.0.1", info.port);
            const auth = appAuth(options.auth, url, "http");
            const { onError } = options;
            gateway = createGateway(workspace, {
              mode: options.mode,
              upstream,
              auth,
              port: info.port,
              now: options.now,
              admission: options.admission,
              ...(options.asker === undefined ? {} : { asker: options.asker }),
              ...(options.deadline_ms === undefined ? {} : { deadline_ms: options.deadline_ms }),
              ...(options.k === undefined ? {} : { k: options.k }),
              ...(options.decisions === undefined ? {} : { decisions: options.decisions }),
              // An error's text may quote what was sent: the key is taken out before anyone prints it.
              ...(onError === undefined
                ? {}
                : {
                    onError: (e: unknown) =>
                      onError(
                        new Error(
                          upstream.redactor.text(e instanceof Error ? e.message : String(e)),
                        ),
                      ),
                  }),
            });
            done({
              url,
              port: info.port,
              resource: auth.mode === "credentials" ? auth.resource : undefined,
              upstream: upstream.url.href,
              close: () =>
                new Promise((closed, fail) => {
                  server.close((e) => (e ? fail(e) : closed()));
                  // Open streams would hold close back until their replies end.
                  (server as { closeAllConnections?: () => void }).closeAllConnections?.();
                }),
            });
          },
        );
        server.once("error", reject);
      }),
  );
}
